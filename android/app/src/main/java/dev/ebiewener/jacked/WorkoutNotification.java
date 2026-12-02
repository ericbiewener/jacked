package dev.ebiewener.jacked;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.SystemClock;
import android.widget.RemoteViews;
import androidx.core.app.NotificationCompat;
import java.time.Instant;
import java.util.Arrays;

public class WorkoutNotification extends BroadcastReceiver {
    private static final String CHANNEL = "workout";
    private static final String STATUS_CHANNEL = "workout_status";
    // A pending system timeout for a rest must never cancel the between-rest notification.
    private static final int REST_ID = 1;
    private static final int WORKOUT_ID = 2;
    private static final int INTENT_FLAGS = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;

    static boolean isEnabled(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        NotificationChannel channel = manager.getNotificationChannel(CHANNEL);
        return manager.areNotificationsEnabled() && (channel == null || channel.getImportance() != NotificationManager.IMPORTANCE_NONE);
    }

    static void update(Context context, String title, long end) {
        NotificationManager notifications = context.getSystemService(NotificationManager.class);
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        SharedPreferences state = context.getSharedPreferences(CHANNEL, Context.MODE_PRIVATE);
        Intent expiry = new Intent(context, WorkoutNotification.class);
        PendingIntent previous = PendingIntent.getBroadcast(context, 0, expiry,
            PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
        if (previous != null) {
            alarms.cancel(previous);
            previous.cancel();
        }
        long remaining = end - System.currentTimeMillis();
        if (title == null || !isEnabled(context)) {
            state.edit().remove("end").apply();
            notifications.cancel(REST_ID);
            notifications.cancel(WORKOUT_ID);
            return;
        }
        boolean resting = remaining > 0;
        state.edit().putLong("end", resting ? end : 0).apply();

        notifications.createNotificationChannels(Arrays.asList(
            new NotificationChannel(CHANNEL, "Workout timer", NotificationManager.IMPORTANCE_LOW),
            new NotificationChannel(STATUS_CHANNEL, "Workout status", NotificationManager.IMPORTANCE_MIN)
        ));
        Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse("dev.ebiewener.jacked://workout"), context, MainActivity.class);
        PendingIntent tap = PendingIntent.getActivity(context, 0, open, INTENT_FLAGS);
        Notification.Builder builder = new Notification.Builder(context, resting ? CHANNEL : STATUS_CHANNEL)
            .setSmallIcon(R.drawable.ic_workout)
            .setContentIntent(tap)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setOngoing(true);
        if (resting) {
            showRest(context, builder, end, remaining);
            expiry.putExtra("end", end).putExtra("title", title);
            alarms.setAndAllowWhileIdle(AlarmManager.RTC, end,
                PendingIntent.getBroadcast(context, 0, expiry, INTENT_FLAGS));
        } else {
            builder.setContentTitle(context.getString(R.string.workout_active));
        }
        notifications.cancel(resting ? WORKOUT_ID : REST_ID);
        notifications.notify(resting ? REST_ID : WORKOUT_ID, builder.build());
    }

    private static void showRest(Context context, Notification.Builder builder, long end, long remaining) {
        String label = context.getString(R.string.rest);
        builder.setWhen(end).setTimeoutAfter(remaining);
        if (Build.VERSION.SDK_INT >= 37) {
            Notification.Metric.TimeDifference timer = Notification.Metric.TimeDifference.forTimer(
                Instant.ofEpochMilli(end), Notification.Metric.TimeDifference.FORMAT_CHRONOMETER);
            builder.setStyle(new Notification.MetricStyle()
                .addMetric(new Notification.Metric(timer, label))
                .setCriticalMetric(0));
        } else if (Build.VERSION.SDK_INT >= 36
                && context.getSystemService(NotificationManager.class).canPostPromotedNotifications()) {
            // Android 16 reads the status-bar countdown from the standard notification chronometer.
            builder.setContentTitle(label).setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(true);
        } else {
            RemoteViews content = new RemoteViews(context.getPackageName(), R.layout.rest_notification);
            content.setChronometerCountDown(R.id.rest_clock, true);
            content.setChronometer(R.id.rest_clock, SystemClock.elapsedRealtime() + remaining, null, true);
            builder.setContentTitle(label).setStyle(new Notification.DecoratedCustomViewStyle())
                .setCustomContentView(content)
                .setCustomBigContentView(content);
            return;
        }
        builder.getExtras().putBoolean(NotificationCompat.EXTRA_REQUEST_PROMOTED_ONGOING, true);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        long end = intent.getLongExtra("end", 0);
        // A skip, finish, or replacement may have overtaken a queued broadcast.
        if (end > 0 && end == context.getSharedPreferences(CHANNEL, Context.MODE_PRIVATE).getLong("end", 0)) {
            update(context, intent.getStringExtra("title"), 0);
        }
    }
}
