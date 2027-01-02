package com.fittrack.app;

import android.app.Service;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import androidx.core.app.NotificationCompat;
import com.getcapacitor.JSObject;
import org.json.JSONArray;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

/** GPS and checkpoints live outside the WebView, including when the screen locks. */
public class RunTrackingService extends Service implements LocationListener {
    private static RunTrackingService active;
    private static final String CHANNEL = "fittrack_run";
    private static final int NOTIFICATION = 4101;
    private LocationManager locations;
    private JSObject session;
    private String uid = "";
    private Location anchor;
    private long startedElapsed;
    private int baseDuration;
    private boolean discard;
    private String routeVersion;
    // java.time.Instant is unavailable on API 24 and 25 without desugaring.
    private final SimpleDateFormat instant = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);

    @Override public void onCreate() {
        super.onCreate();
        instant.setTimeZone(TimeZone.getTimeZone("UTC"));
    }
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable checkpoint = new Runnable() {
        @Override public void run() { persist(); handler.postDelayed(this, 5000); }
    };

    public static void clear(Context context, String owner) {
        if (active != null && active.uid.equals(owner)) {
            active.discard = true;
            context.stopService(new Intent(context, RunTrackingService.class));
        }
        context.getSharedPreferences("fittrack_runs", 0).edit().remove(owner).apply();
    }
    public static String owner() { return active == null ? "" : active.uid; }
    public static JSObject snapshot(Context context, String owner, String version, int offset) throws Exception {
        JSObject result = new JSObject();
        boolean isActive = active != null && active.uid.equals(owner);
        result.put("active", isActive);
        if (isActive) {
            active.updateMetrics();
            result.put("routeVersion", active.routeVersion);
            JSONArray route = active.session.optJSONArray("route");
            if (route != null && RunTrackingMath.canAppend(active.routeVersion, version, offset, route.length())) {
                // Copy only the metrics and the newly appended coordinates across the bridge.
                JSObject metrics = new JSObject();
                var keys = active.session.keys();
                while (keys.hasNext()) {
                    String key = keys.next();
                    if (!key.equals("route")) metrics.put(key, active.session.get(key));
                }
                JSONArray points = new JSONArray();
                for (int i = offset; i < route.length(); i++) points.put(route.get(i));
                metrics.put("route", points);
                result.put("routeOffset", offset);
                result.put("session", new JSObject(metrics.toString()));
            } else {
                result.put("session", new JSObject(active.session.toString()));
            }
        } else {
            String raw = context.getSharedPreferences("fittrack_runs", 0).getString(owner, null);
            if (raw != null) result.put("session", new JSObject(raw));
        }
        return result;
    }
    @Override public IBinder onBind(Intent intent) { return null; }
    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || !intent.hasExtra("session")) { stopSelf(); return START_NOT_STICKY; }
        try {
            if (locations != null) locations.removeUpdates(this);
            handler.removeCallbacks(checkpoint);
            session = new JSObject(intent.getStringExtra("session"));
            uid = session.getString("userId");
            baseDuration = session.optInt("durationSeconds");
            startedElapsed = android.os.SystemClock.elapsedRealtime();
            anchor = null;
            discard = false;
            routeVersion = java.util.UUID.randomUUID().toString();
            active = this;
            android.content.Context ui = FitTrackLocale.localized(this);
            NotificationManager notifications = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (Build.VERSION.SDK_INT >= 26) notifications.createNotificationChannel(new NotificationChannel(CHANNEL, ui.getString(R.string.run_channel), NotificationManager.IMPORTANCE_LOW));
            Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
            PendingIntent pending = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            Notification notification = new NotificationCompat.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_run_notification).setContentTitle(ui.getString(R.string.run_title))
                .setContentText(ui.getString(R.string.run_description))
                .setContentIntent(pending).setOngoing(true).setOnlyAlertOnce(true).build();
            if (checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION)
                    != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                throw new SecurityException("Allow precise location access to record a run.");
            }
            if (Build.VERSION.SDK_INT >= 29) startForeground(NOTIFICATION, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
            else startForeground(NOTIFICATION, notification);
            locations = (LocationManager) getSystemService(LOCATION_SERVICE);
            session.remove("trackingError");
            boolean provider = false;
            for (String name : new String[]{LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER}) {
                if (locations.isProviderEnabled(name)) {
                    locations.requestLocationUpdates(name, 1000, 0, this, Looper.getMainLooper()); provider = true;
                }
            }
            if (!provider) throw new IllegalStateException("Enable location services before starting a run.");
            persist(); handler.postDelayed(checkpoint, 5000);
        } catch (Exception error) {
            if (session != null) { session.put("trackingError", error.getMessage()); persist(); }
            stopSelf();
        }
        // A killed service leaves its durable checkpoint; resume requires the user
        // to reopen the app. Android force-stop cannot be bypassed by an application.
        return START_NOT_STICKY;
    }
    @Override public void onLocationChanged(Location location) {
        if (session == null || !location.hasAccuracy() || location.getAccuracy() > 50 || location.getTime() < System.currentTimeMillis() - 30000) return;
        long fixElapsed = location.getElapsedRealtimeNanos() / 1000000;
        if (fixElapsed < startedElapsed) return;
        try {
            JSONArray route = session.optJSONArray("route");
            if (route == null) route = new JSONArray();
            if (anchor != null) {
                long anchorElapsed = anchor.getElapsedRealtimeNanos() / 1000000;
                double seconds = (fixElapsed - anchorElapsed) / 1000.0;
                double distance = anchor.distanceTo(location);
                if (seconds <= 0) return;
                if (seconds > 60) { anchor = location; persist(); return; }
                if (!RunTrackingMath.acceptSegment(distance, seconds, location.getAccuracy())) return;
                double metresBefore = session.optDouble("distanceMeters");
                JSONArray times = session.optJSONArray("kilometreTimes");
                if (times != null) {
                    double startSeconds = baseDuration + (anchorElapsed - startedElapsed) / 1000.0;
                    // The speed/gap filter accepts at most 720 m per fix.
                    double crossing = RunTrackingMath.crossingTime(metresBefore, distance, times.length(),
                        startSeconds, startSeconds + seconds);
                    if (Double.isFinite(crossing)) times.put(Math.floor(crossing));
                }
                session.put("distanceMeters", metresBefore + distance);
            }
            anchor = new Location(location);
            route.put(new JSONArray().put(location.getLatitude()).put(location.getLongitude()));
            // Keep a bounded full-session route, preserving its first/latest point.
            if (route.length() > 5000) {
                routeVersion = java.util.UUID.randomUUID().toString();
                JSONArray compact = new JSONArray();
                for (int i = 0; i < route.length() - 1; i += 2) compact.put(route.get(i));
                compact.put(route.get(route.length() - 1)); route = compact;
            }
            session.put("route", route); session.put("gpsAccuracy", location.getAccuracy());
            // The five-second checkpoint batches fixes. Save the first fix and final stop immediately.
            if (route.length() == 1) persist();
        } catch (Exception error) { session.put("trackingError", "Could not record a GPS position."); }
    }
    private void persist() {
        if (discard || session == null || uid.isEmpty()) return;
        try {
            updateMetrics();
            getSharedPreferences("fittrack_runs", 0).edit().putString(uid, session.toString()).apply();
        } catch (Exception ignored) { /* Retain the previous durable checkpoint. */ }
    }
    private void updateMetrics() {
        if (session == null) return;
        int duration = Math.min(604800, baseDuration + (int)((android.os.SystemClock.elapsedRealtime() - startedElapsed) / 1000));
        double distance = session.optDouble("distanceMeters");
        session.put("durationSeconds", duration);
        session.put("endedAt", instant.format(new Date()));
        session.put("steps", (int)(distance / 1.2));
        session.put("averageSpeedKmh", duration > 0 ? distance / duration * 3.6 : 0);
        session.put("calories", distance / 1000 * 60);
    }
    @Override public void onDestroy() {
        persist(); handler.removeCallbacks(checkpoint);
        if (locations != null) {
            try { locations.removeUpdates(this); } catch (SecurityException ignored) { /* Permission was revoked. */ }
        }
        if (active == this) active = null;
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }
    @Override public void onProviderDisabled(String provider) {
        if (session != null) { session.put("trackingError", "Location services are disabled. Enable them to continue recording."); persist(); }
    }
    @Override public void onProviderEnabled(String provider) { if (session != null) session.remove("trackingError"); }
    @Override public void onStatusChanged(String provider, int status, Bundle extras) {}
}
