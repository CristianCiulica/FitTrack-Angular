import HealthKit
import UIKit
import Capacitor
import AuthenticationServices
import CryptoKit
import CoreLocation

class FitTrackBridge: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(FitTrackRun())
        bridge?.registerPluginInstance(FitTrackDevice())
        bridge?.registerPluginInstance(FitTrackApple())
    }
}

@objc(FitTrackApple)
final class FitTrackApple: CAPPlugin, CAPBridgedPlugin, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    let identifier = "FitTrackApple"
    let jsName = "FitTrackApple"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "signIn", returnType: CAPPluginReturnPromise)]
    private var pending: CAPPluginCall?
    private var nonce = ""
    private var controller: ASAuthorizationController?
    private var anchor: UIWindow?

    @objc func signIn(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.pending == nil, let window = self.bridge?.viewController?.view.window else {
                call.reject("Sign-in unavailable")
                return
            }
            self.pending = call
            self.anchor = window
            self.nonce = UUID().uuidString + UUID().uuidString
            let request = ASAuthorizationAppleIDProvider().createRequest()
            request.requestedScopes = [.email, .fullName]
            request.nonce = SHA256.hash(data: Data(self.nonce.utf8)).map { String(format: "%02x", $0) }.joined()
            let flow = ASAuthorizationController(authorizationRequests: [request])
            self.controller = flow
            flow.delegate = self
            flow.presentationContextProvider = self
            flow.performRequests()
        }
    }

    func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        anchor ?? ASPresentationAnchor()
    }

    private func reset() {
        controller = nil
        pending = nil
        anchor = nil
        nonce = ""
    }

    func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization result: ASAuthorization) {
        defer { reset() }
        guard let credential = result.credential as? ASAuthorizationAppleIDCredential,
              let data = credential.identityToken, let token = String(data: data, encoding: .utf8) else {
            pending?.reject("Apple did not return an identity token")
            return
        }
        pending?.resolve(["idToken": token, "rawNonce": nonce])
    }

    func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        let cancelled = (error as? ASAuthorizationError)?.code == .canceled
        pending?.reject("Apple sign-in ended", cancelled ? "auth/popup-closed-by-user" : "auth/apple-failed")
        reset()
    }
}

// Location updates run only while the user is recording. An interrupted session
// can be recovered but never restarts GPS without an explicit user action.
@objc(FitTrackRun)
final class FitTrackRun: CAPPlugin, CAPBridgedPlugin, CLLocationManagerDelegate {
    let identifier = "FitTrackRun"
    let jsName = "FitTrackRun"
    let pluginMethods: [CAPPluginMethod] = ["start", "snapshot", "stop", "clear"].map {
        CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise)
    }
    private lazy var manager: CLLocationManager = {
        let gps = CLLocationManager()
        gps.activityType = .fitness
        gps.desiredAccuracy = kCLLocationAccuracyBest
        gps.distanceFilter = 4
        gps.pausesLocationUpdatesAutomatically = false
        gps.allowsBackgroundLocationUpdates = true
        gps.showsBackgroundLocationIndicator = true
        gps.delegate = self
        return gps
    }()
    private var pending: CAPPluginCall?
    private var current: [String: Any] = [:]
    private var owner: String?
    private var started = ProcessInfo.processInfo.systemUptime
    private var startedAt = Date()
    private var previous: CLLocation?
    private var base = 0
    private var lastSave: TimeInterval = 0
    private var route: [[Double]] = []
    private var routeVersion = UUID().uuidString

    private func key(_ uid: String) -> String { "fittrack.run." + uid }

    @objc func start(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.owner == nil, self.pending == nil,
                  let uid = call.getObject("session")?["userId"] as? String, !uid.isEmpty else {
                call.reject("Another run is active or the account is unavailable.")
                return
            }
            self.pending = call
            if self.manager.authorizationStatus == .notDetermined {
                self.manager.requestWhenInUseAuthorization()
            } else {
                self.locationManagerDidChangeAuthorization(self.manager)
            }
        }
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        let status = manager.authorizationStatus
        guard status != .notDetermined else { return }
        guard status == .authorizedAlways || status == .authorizedWhenInUse else {
            pending?.reject("Allow location access in Settings to record a run.")
            pending = nil
            if owner != nil { finish("Location permission was removed.") }
            return
        }
        guard let call = pending, let seed = call.getObject("session"), let uid = seed["userId"] as? String else { return }
        pending = nil
        guard manager.accuracyAuthorization == .fullAccuracy else {
            call.reject("Enable Precise Location for FitTrack in Settings.")
            return
        }
        owner = uid
        current = seed
        current.removeValue(forKey: "trackingError")
        routeVersion = UUID().uuidString
        route = seed["route"] as? [[Double]] ?? []
        previous = nil
        base = seed["durationSeconds"] as? Int ?? 0
        started = ProcessInfo.processInfo.systemUptime
        startedAt = Date()
        manager.startUpdatingLocation()
        persist()
        call.resolve()
    }

    private func snapshotData(offset: Int = 0) -> [String: Any] {
        var result = current
        let elapsed = min(604800, base + Int(ProcessInfo.processInfo.systemUptime - started))
        let metres = current["distanceMeters"] as? Double ?? 0
        result["route"] = offset == 0 ? route : Array(route.dropFirst(offset))
        result["durationSeconds"] = elapsed
        let timestamp = ISO8601DateFormatter()
        timestamp.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        result["endedAt"] = timestamp.string(from: Date())
        result["steps"] = Int(metres / 1.2)
        result["averageSpeedKmh"] = elapsed > 0 ? metres * 3.6 / Double(elapsed) : 0
        result["calories"] = metres * 0.06
        return result
    }

    private func persist() {
        guard let uid = owner else { return }
        guard let data = try? JSONSerialization.data(withJSONObject: snapshotData()) else { return }
        UserDefaults.standard.set(data, forKey: key(uid))
        lastSave = ProcessInfo.processInfo.systemUptime
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard owner != nil else { return }
        for fix in locations {
            guard fix.timestamp >= startedAt, (0...50).contains(fix.horizontalAccuracy) else { continue }
            if let last = previous {
                let seconds = fix.timestamp.timeIntervalSince(last.timestamp)
                if seconds > 60 { previous = fix; continue }
                let delta = fix.distance(from: last)
                guard seconds > 0, delta / seconds <= 12, delta >= max(4, min(12, fix.horizontalAccuracy * 0.4)) else { continue }
                let metres = current["distanceMeters"] as? Double ?? 0
                if var times = current["kilometreTimes"] as? [Double] {
                    let remaining = Double(times.count + 1) * 1000 - metres
                    if remaining > 0 && remaining <= delta {
                        times.append(Double(base) + last.timestamp.timeIntervalSince(startedAt) + seconds * remaining / delta)
                        current["kilometreTimes"] = times
                    }
                }
                current["distanceMeters"] = metres + delta
            }
            previous = fix
            current.removeValue(forKey: "trackingError")
            current["gpsAccuracy"] = fix.horizontalAccuracy
            route.append([fix.coordinate.latitude, fix.coordinate.longitude])
            if route.count > 5000 {
                routeVersion = UUID().uuidString
                route = stride(from: 0, to: route.count, by: 2).map { route[$0] }
            }
        }
        if route.count == 1 || ProcessInfo.processInfo.systemUptime - lastSave >= 5 { persist() }
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        guard owner != nil else { return }
        if (error as? CLError)?.code == .denied { finish("Location access was denied.") }
        else { current["trackingError"] = "Waiting for GPS signal…" }
    }

    private func finish(_ message: String? = nil) {
        manager.stopUpdatingLocation()
        if let message { current["trackingError"] = message }
        persist()
        owner = nil
        previous = nil
        route = []
        current = [:]
    }

    @objc func snapshot(_ call: CAPPluginCall) { respond(call, stop: false, clear: false) }
    @objc func stop(_ call: CAPPluginCall) { respond(call, stop: true, clear: false) }
    @objc func clear(_ call: CAPPluginCall) { respond(call, stop: true, clear: true) }

    private func respond(_ call: CAPPluginCall, stop: Bool, clear: Bool) {
        DispatchQueue.main.async {
            guard let uid = call.getString("owner"), !uid.isEmpty else { call.reject("Missing account"); return }
            if stop && (self.pending?.getObject("session")?["userId"] as? String) == uid {
                self.pending?.reject("Run cancelled")
                self.pending = nil
            }
            if stop && self.owner == uid { self.finish() }
            if clear { UserDefaults.standard.removeObject(forKey: self.key(uid)) }
            let active = self.owner == uid
            var result: [String: Any] = ["active": active]
            if active {
                let offset = call.getInt("routeOffset") ?? 0
                result["routeVersion"] = self.routeVersion
                if call.getString("routeVersion") == self.routeVersion && offset > 0 && offset <= self.route.count {
                    result["routeOffset"] = offset
                    result["session"] = self.snapshotData(offset: offset)
                } else {
                    result["session"] = self.snapshotData()
                }
            } else if let data = UserDefaults.standard.data(forKey: self.key(uid)) {
                result["session"] = try? JSONSerialization.jsonObject(with: data)
            }
            call.resolve(result)
        }
    }
}

@objc(FitTrackDevice)
final class FitTrackDevice: CAPPlugin, CAPBridgedPlugin {
    let identifier = "FitTrackDevice"
    let jsName = "FitTrackDevice"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readToday", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "haptic", returnType: CAPPluginReturnPromise)
    ]
    @objc func haptic(_ call: CAPPluginCall) {
        let cue = call.getString("cue")
        DispatchQueue.main.async {
            switch cue {
            case "selection": UISelectionFeedbackGenerator().selectionChanged()
            case "restComplete": UINotificationFeedbackGenerator().notificationOccurred(.success)
            case "hold": UIImpactFeedbackGenerator(style: .heavy).impactOccurred()
            case "calories": UIImpactFeedbackGenerator(style: .light).impactOccurred()
            default: UIImpactFeedbackGenerator(style: .medium).impactOccurred()
            }
            call.resolve()
        }
    }

    private static weak var current: FitTrackDevice?
    private static var pending: String?
    private lazy var store = HKHealthStore()

    override func load() {
        Self.current = self
        if let page = Self.pending {
            Self.pending = nil
            Self.open(page)
        }
    }

    static func open(_ page: String) {
        guard let plugin = current else { pending = page; return }
        plugin.notifyListeners("shortcut", data: ["page": page], retainUntilConsumed: true)
    }

    @objc func available(_ call: CAPPluginCall) {
        call.resolve(["enabled": HKHealthStore.isHealthDataAvailable()])
    }

    @objc func readToday(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable(),
              let steps = HKQuantityType.quantityType(forIdentifier: .stepCount) else {
            call.reject("Steps unavailable")
            return
        }
        store.requestAuthorization(toShare: [], read: [steps]) { success, error in
            guard success, error == nil else { call.reject("Steps unavailable"); return }
            let now = Date()
            let start = Calendar.current.startOfDay(for: now)
            let predicate = HKQuery.predicateForSamples(withStart: start, end: now, options: .strictStartDate)
            let query = HKStatisticsQuery(quantityType: steps, quantitySamplePredicate: predicate,
                                          options: .cumulativeSum) { _, result, _ in
                guard let sum = result?.sumQuantity() else { call.resolve(); return }
                call.resolve(["count": Int(sum.doubleValue(for: .count()))])
            }
            self.store.execute(query)
        }
    }
}
