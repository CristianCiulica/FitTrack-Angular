package com.fittrack.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

public class QuickActionsWidget extends AppWidgetProvider {
    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.quick_actions);
        Context ui = FitTrackLocale.localized(context);
        views.setTextViewText(R.id.training, ui.getString(R.string.widget_training));
        views.setTextViewText(R.id.diary, ui.getString(R.string.widget_diary));
        link(context, views, R.id.training, "workouts");
        link(context, views, R.id.diary, "nutrition");
        for (int id : ids) manager.updateAppWidget(id, views);
    }
    private void link(Context context, RemoteViews views, int id, String page) {
        Intent intent = new Intent(context, MainActivity.class)
            .putExtra("fittrackShortcut", page).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        views.setOnClickPendingIntent(id, PendingIntent.getActivity(context, id, intent,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
    }
}
