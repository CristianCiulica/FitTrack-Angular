package com.fittrack.app;

import android.content.Intent;
import android.health.connect.*;
import android.health.connect.datatypes.StepsRecord;
import android.os.Build;
import android.view.HapticFeedbackConstants;
import android.os.OutcomeReceiver;
import androidx.annotation.RequiresApi;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import java.time.*;

@CapacitorPlugin(name = "FitTrackDevice", permissions = {
    @Permission(alias = "steps", strings = {"android.permission.health.READ_STEPS"})
})
public class DeviceActivityPlugin extends Plugin {
    @PluginMethod
    public void setLanguage(PluginCall call) {
        FitTrackLocale.save(getContext(), call.getString("language"));
        call.resolve();
    }

    @Override public void load() { handleOnNewIntent(getActivity().getIntent()); }

    @Override protected void handleOnNewIntent(Intent intent) {
        if (intent == null) return;
        String page = intent.getStringExtra("fittrackShortcut");
        if (!"nutrition".equals(page) && !"workouts".equals(page)) return;
        intent.removeExtra("fittrackShortcut");
        JSObject data = new JSObject();
        data.put("page", page);
        notifyListeners("shortcut", data, true);
    }

    @PluginMethod public void haptic(PluginCall call) {
        String cue = call.getString("cue", "confirm");
        getActivity().runOnUiThread(() -> {
            int feedback = HapticFeedbackConstants.VIRTUAL_KEY;
            if ("hold".equals(cue) || "restComplete".equals(cue)) {
                feedback = HapticFeedbackConstants.LONG_PRESS;
            } else if ("selection".equals(cue) || "calories".equals(cue)) {
                feedback = HapticFeedbackConstants.KEYBOARD_TAP;
            } else if (Build.VERSION.SDK_INT >= 30) {
                feedback = HapticFeedbackConstants.CONFIRM;
            }
            getBridge().getWebView().performHapticFeedback(feedback);
            call.resolve();
        });
    }

    @PluginMethod public void available(PluginCall call) {
        JSObject data = new JSObject();
        data.put("enabled", Build.VERSION.SDK_INT >= 34 && Steps.available(getContext()));
        call.resolve(data);
    }

    @PluginMethod public void readToday(PluginCall call) {
        if (Build.VERSION.SDK_INT < 34) { call.unavailable(); return; }
        if (getPermissionState("steps") == PermissionState.GRANTED) read(call);
        else requestPermissionForAlias("steps", call, "read");
    }

    @PermissionCallback private void read(PluginCall call) {
        if (Build.VERSION.SDK_INT < 34 || getPermissionState("steps") != PermissionState.GRANTED) {
            call.reject("Steps permission unavailable");
            return;
        }
        try { Steps.query(getContext(), call); }
        catch (RuntimeException error) { call.reject("Steps unavailable"); }
    }

    @RequiresApi(34)
    private static class Steps {
        static boolean available(android.content.Context context) {
            return context.getSystemService(HealthConnectManager.class) != null;
        }
        static void query(android.content.Context context, PluginCall call) {
            ZonedDateTime now = ZonedDateTime.now();
            TimeInstantRangeFilter range = new TimeInstantRangeFilter.Builder()
                .setStartTime(now.toLocalDate().atStartOfDay(now.getZone()).toInstant())
                .setEndTime(now.toInstant()).build();
            AggregateRecordsRequest<Long> request = new AggregateRecordsRequest.Builder<Long>(range)
                .addAggregationType(StepsRecord.STEPS_COUNT_TOTAL).build();
            context.getSystemService(HealthConnectManager.class).aggregate(request, context.getMainExecutor(),
                new OutcomeReceiver<AggregateRecordsResponse<Long>, HealthConnectException>() {
                    public void onResult(AggregateRecordsResponse<Long> result) {
                        Long count = result.get(StepsRecord.STEPS_COUNT_TOTAL);
                        JSObject data = new JSObject();
                        if (count != null) data.put("count", count);
                        call.resolve(data);
                    }
                    public void onError(HealthConnectException error) { call.reject("Steps unavailable"); }
                });
        }
    }
}
