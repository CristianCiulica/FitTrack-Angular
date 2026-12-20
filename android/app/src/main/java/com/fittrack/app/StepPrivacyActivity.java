package com.fittrack.app;

import android.app.Activity;
import android.os.Bundle;
import android.app.AlertDialog;

public class StepPrivacyActivity extends Activity {
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        new AlertDialog.Builder(this).setTitle("FitTrack · Steps")
            .setMessage("When you tap Read steps, FitTrack reads today's total from Health Connect to show it on Home. This total stays in memory on this device. It is not uploaded or added to your recorded workouts. Revoke access at any time in Health Connect.")
            .setPositiveButton(android.R.string.ok, (dialog, id) -> finish())
            .setOnCancelListener(dialog -> finish()).show();
    }
}
