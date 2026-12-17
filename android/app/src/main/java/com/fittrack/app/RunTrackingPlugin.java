package com.fittrack.app;

import android.Manifest;
import android.content.Intent;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.PermissionState;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(name = "FitTrackRun", permissions = {
    @Permission(alias = "location", strings = {Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}),
    @Permission(alias = "notifications", strings = {Manifest.permission.POST_NOTIFICATIONS})
})
public class RunTrackingPlugin extends Plugin {
    private final Handler main = new Handler(Looper.getMainLooper());

    @PluginMethod public void start(PluginCall call) {
        if (getPermissionState("location") != PermissionState.GRANTED) {
            requestPermissionForAlias("location", call, "locationResult");
            return;
        }
        requestNotifications(call);
    }
    @PermissionCallback private void locationResult(PluginCall call) {
        if (getPermissionState("location") != PermissionState.GRANTED) {
            call.reject("Location permission is required to record a run."); return;
        }
        requestNotifications(call);
    }
    private void requestNotifications(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "notificationResult");
            return;
        }
        begin(call);
    }
    @PermissionCallback private void notificationResult(PluginCall call) { begin(call); }
    private void begin(PluginCall call) {
        JSObject session = call.getObject("session");
        if (session == null || session.optString("userId").isEmpty()) {
            call.reject("A signed-in runner is required."); return;
        }
        try {
            Intent intent = new Intent(getContext(), RunTrackingService.class);
            intent.putExtra("session", session.toString());
            ContextCompat.startForegroundService(getContext(), intent);
            call.resolve();
        } catch (Exception error) { call.reject("Could not start run tracking.", error); }
    }
    @PluginMethod public void snapshot(PluginCall call) { respond(call, false, false); }
    @PluginMethod public void stop(PluginCall call) { respond(call, true, false); }
    @PluginMethod public void clear(PluginCall call) { respond(call, true, true); }

    // Serialize with the service's location callbacks, including onDestroy.
    private void respond(PluginCall call, boolean stop, boolean clear) {
        String owner = call.getString("owner", "");
        if (owner.isEmpty()) { call.reject("Missing account"); return; }
        main.post(() -> {
            try {
                if (clear) {
                    RunTrackingService.clear(getContext(), owner);
                    call.resolve();
                    return;
                }
                JSObject result = RunTrackingService.snapshot(getContext(), owner,
                    stop ? null : call.getString("routeVersion"), call.getInt("routeOffset", 0));
                if (stop && owner.equals(RunTrackingService.owner())) {
                    getContext().stopService(new Intent(getContext(), RunTrackingService.class));
                    result.put("active", false);
                }
                call.resolve(result);
            } catch (Exception error) { call.reject("Could not access the run.", error); }
        });
    }
}
