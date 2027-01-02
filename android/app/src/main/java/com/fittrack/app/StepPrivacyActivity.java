package com.fittrack.app;

import android.app.Activity;
import android.os.Bundle;
import android.app.AlertDialog;

public class StepPrivacyActivity extends Activity {
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        android.content.Context ui = FitTrackLocale.localized(this);
        new AlertDialog.Builder(this).setTitle(ui.getString(R.string.steps_title))
            .setMessage(ui.getString(R.string.steps_message))
            .setPositiveButton(android.R.string.ok, (dialog, id) -> finish())
            .setOnCancelListener(dialog -> finish()).show();
    }
}
