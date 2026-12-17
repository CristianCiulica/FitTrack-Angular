package com.fittrack.app;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(name = "FitTrackFoodScanner", permissions = {
    @Permission(alias = "camera", strings = {Manifest.permission.CAMERA})
})
public class FoodScannerPlugin extends Plugin {
    @PluginMethod
    public void scan(PluginCall call) {
        if (getPermissionState("camera") == PermissionState.GRANTED) {
            openScanner(call);
        } else {
            requestPermissionForAlias("camera", call, "cameraPermission");
        }
    }

    @PermissionCallback
    private void cameraPermission(PluginCall call) {
        if (getPermissionState("camera") == PermissionState.GRANTED) {
            openScanner(call);
        } else {
            call.reject("Camera permission denied.", "CAMERA_DENIED");
        }
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        try {
            getActivity().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.fromParts("package", getContext().getPackageName(), null)));
            call.resolve();
        } catch (RuntimeException error) {
            call.reject("Could not open app settings.", error);
        }
    }

    private void openScanner(PluginCall call) {
        startActivityForResult(call, new Intent(getContext(), FoodScannerActivity.class), "scanResult");
    }

    @ActivityCallback
    private void scanResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() == FoodScannerActivity.RESULT_CAMERA_UNAVAILABLE) {
            call.reject("Camera unavailable.", "CAMERA_UNAVAILABLE");
            return;
        }
        JSObject data = new JSObject();
        Intent intent = result.getData();
        if (result.getResultCode() == Activity.RESULT_OK && intent != null) {
            data.put("code", intent.getStringExtra("code"));
            data.put("upce", intent.getBooleanExtra("upce", false));
        }
        call.resolve(data);
    }
}
