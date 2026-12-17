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
        return isEnabled(context, CHANNEL);
    }

    static boolean isEnabled(Context context, String channelId) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        NotificationChannel channel = manager.getNotificationChannel(channelId);
        return manager.areNotificationsEnabled() && (channel == null || channel.getImportance() != NotificationManager.IMPORTANCE_NONE);
    }

    static boolean canScheduleExactAlarms(Context context) {
        return Build.VERSION.SDK_INT < 31 || context.getSystemService(AlarmManager.class).canScheduleExactAlarms();
    }

    // Both the WebView and the alarm receiver can observe expiry. Only the first plays the chime.
    static boolean update(Context context, boolean active, long end) {
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        SharedPreferences state = context.getSharedPreferences(CHANNEL, Context.MODE_PRIVATE);
        Intent expiry = new Intent(context, WorkoutNotification.class);
        long remaining = end - System.currentTimeMillis();
        boolean resting = active && remaining > 0;
        boolean chime = active && end > 0 && !resting && state.getLong("alertedEnd", 0) != end;
        SharedPreferences.Editor change = state.edit().putLong("end", resting ? end : 0);
        if (chime) change.putLong("alertedEnd", end);
        change.apply();

        if (resting) {
            // Cancel the old token as well, so an already queued broadcast retains its own deadline.
            PendingIntent alarm = PendingIntent.getBroadcast(context, 0, expiry.putExtra("end", end),
                PendingIntent.FLAG_CANCEL_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            scheduleAlarm(context, alarms, end, alarm);
        } else {
            PendingIntent previous = PendingIntent.getBroadcast(context, 0, expiry,
                PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
            if (previous != null) {
                alarms.cancel(previous);
                previous.cancel();
            }
        }
        showNotification(context, active, resting ? end : 0, remaining);
        return chime;
    }

    private static PendingIntent openWorkout(Context context) {
        Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse("dev.ebiewener.jacked://workout"), context, MainActivity.class);
        return PendingIntent.getActivity(context, 0, open, INTENT_FLAGS);
    }

    private static void scheduleAlarm(Context context, AlarmManager alarms, long end, PendingIntent alarm) {
        if (canScheduleExactAlarms(context)) {
            try {
                // Alarm clocks can wake the device for successive short rests even in Doze.
                alarms.setAlarmClock(new AlarmManager.AlarmClockInfo(end, openWorkout(context)), alarm);
                return;
            } catch (SecurityException revoked) {
                // Access may change between the check and scheduling.
            }
        }
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, end, alarm);
    }

    private static void showNotification(Context context, boolean active, long end, long remaining) {
        NotificationManager notifications = context.getSystemService(NotificationManager.class);
        if (!active || !isEnabled(context)) {
            notifications.cancel(REST_ID);
            notifications.cancel(WORKOUT_ID);
            return;
        }
        boolean resting = end > 0;

        notifications.createNotificationChannels(Arrays.asList(
            new NotificationChannel(CHANNEL, "Workout timer", NotificationManager.IMPORTANCE_LOW),
            new NotificationChannel(STATUS_CHANNEL, "Workout status", NotificationManager.IMPORTANCE_MIN)
        ));
        Notification.Builder builder = new Notification.Builder(context, resting ? CHANNEL : STATUS_CHANNEL)
            .setSmallIcon(R.drawable.ic_workout)
            .setContentIntent(openWorkout(context))
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setOngoing(true);
        if (resting) {
            showRest(context, builder, end, remaining);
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
        long end = context.getSharedPreferences(CHANNEL, Context.MODE_PRIVATE).getLong("end", 0);
        if (end <= 0) return;
        if (AlarmManager.ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED.equals(intent.getAction())) {
            if (!canScheduleExactAlarms(context)) return;
        } else if (end != intent.getLongExtra("end", 0)) {
            return; // A skip, finish, or replacement overtook this broadcast.
        }
        if (update(context, true, end)) {
            RestChime.play(context, goAsync());
        }
    }
}
