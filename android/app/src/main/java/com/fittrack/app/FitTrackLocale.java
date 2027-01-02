package com.fittrack.app;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.res.Configuration;
import java.util.Locale;

final class FitTrackLocale {
    private static final String STORE = "fittrack_ui";
    private FitTrackLocale() {}

    static Context localized(Context base) {
        String tag = base.getSharedPreferences(STORE, 0).getString("language", null);
        if (tag == null) return base;
        Configuration config = new Configuration(base.getResources().getConfiguration());
        config.setLocale(Locale.forLanguageTag(tag));
        return base.createConfigurationContext(config);
    }

    static void save(Context context, String tag) {
        if (!"en".equals(tag) && !"ro".equals(tag)) return;
        android.content.SharedPreferences prefs = context.getSharedPreferences(STORE, 0);
        if (tag.equals(prefs.getString("language", null))) return;
        prefs.edit().putString("language", tag).apply();
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager != null) {
            int[] ids = manager.getAppWidgetIds(new ComponentName(context, QuickActionsWidget.class));
            if (ids.length > 0) new QuickActionsWidget().onUpdate(context, manager, ids);
        }
    }
}
