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
import android.service.notification.StatusBarNotification;
import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.StringJoiner;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public class PTReminder extends BroadcastReceiver {
    static final String CHANNEL = "pt_reminders";
    private static final int ID = 3;

    private static SharedPreferences state(Context context) {
        return context.getSharedPreferences(CHANNEL, Context.MODE_PRIVATE);
    }

    static String remaining(JSONArray plan, LocalDate date, ZoneId zone) throws JSONException {
        int weekday = 1 << (date.getDayOfWeek().getValue() % 7); // Sunday is bit 0.
        StringJoiner names = new StringJoiner(", ");
        for (int i = 0; i < plan.length(); i++) {
            JSONObject exercise = plan.getJSONObject(i);
            if ((exercise.getInt("days") & weekday) == 0) continue;
            if (exercise.has("completedAt") &&
                Instant.ofEpochMilli(exercise.getLong("completedAt")).atZone(zone).toLocalDate().equals(date)) continue;
            names.add(exercise.getString("name"));
        }
        return names.toString();
    }

    static long nextAlarm(JSONArray plan, LocalTime time, ZonedDateTime now) throws JSONException {
        // Include this weekday next week if today's reminder has passed or PT is done.
        for (int offset = 0; offset <= 7; offset++) {
            LocalDate date = now.toLocalDate().plusDays(offset);
            ZonedDateTime candidate = date.atTime(time).atZone(now.getZone());
            if (candidate.isAfter(now) && !remaining(plan, date, now.getZone()).isEmpty()) {
                return candidate.toInstant().toEpochMilli();
            }
        }
        return 0;
    }

    static void sync(Context context, String time, String plan) {
        SharedPreferences state = state(context);
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        PendingIntent alarm = PendingIntent.getBroadcast(context, 0, new Intent(context, PTReminder.class),
            PendingIntent.FLAG_IMMUTABLE);
        NotificationManager notifications = context.getSystemService(NotificationManager.class);

        if (time != null && plan != null) {
            try {
                JSONArray exercises = new JSONArray(plan);
                LocalTime at = LocalTime.parse(time);
                ZonedDateTime now = ZonedDateTime.now();
                LocalDate today = now.toLocalDate();
                long deadline = today.atTime(at).atZone(now.getZone()).toInstant().toEpochMilli();
                long next = nextAlarm(exercises, at, now);
                String body = remaining(exercises, today, now.getZone());

                // Only deliver a previously scheduled deadline. A late broadcast, a time
                // edit and the foreground clock all consult the same saved deadline.
                boolean due = state.getLong("next", 0) == deadline && now.toInstant().toEpochMilli() >= deadline;
                boolean shown = today.toString().equals(state.getString("shown", null));
                SharedPreferences.Editor edit = state.edit().putString("time", time).putString("plan", plan)
                    .putLong("next", next);
                if (body.isEmpty() || !WorkoutNotification.isEnabled(context, CHANNEL)) {
                    notifications.cancel(ID);
                } else if (due && !shown) {
                    show(context, notifications, body, now);
                    edit.putString("shown", today.toString());
                } else if (shown && !plan.equals(state.getString("plan", null))) {
                    // Update a visible reminder quietly. Never bring back a dismissed one.
                    for (StatusBarNotification item : notifications.getActiveNotifications()) {
                        if (item.getId() == ID) show(context, notifications, body, now);
                    }
                }
                edit.apply();
                if (next == 0) alarms.cancel(alarm);
                else schedule(context, alarms, alarm, next);
                return;
            } catch (JSONException | DateTimeException invalid) {
                // Drop an unreadable schedule instead of sending stale exercise names.
            }
        }
        state.edit().clear().apply();
        alarms.cancel(alarm);
        notifications.cancel(ID);
    }

    private static void schedule(Context context, AlarmManager alarms, PendingIntent alarm, long next) {
        if (WorkoutNotification.canScheduleExactAlarms(context)) {
            try {
                alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, alarm);
                return;
            } catch (SecurityException revoked) {
                // Alarm access may have changed since the check.
            }
        }
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, alarm);
    }

    private static void show(Context context, NotificationManager notifications, String body, ZonedDateTime now) {
        notifications.createNotificationChannel(
            new NotificationChannel(CHANNEL, "PT reminders", NotificationManager.IMPORTANCE_DEFAULT));
        Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse("dev.ebiewener.jacked://pt"), context, MainActivity.class);
        long midnight = now.toLocalDate().plusDays(1).atStartOfDay(now.getZone()).toInstant().toEpochMilli();
        notifications.notify(ID, new Notification.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_workout)
            .setContentTitle("PT left today")
            .setContentText(body)
            .setStyle(new Notification.BigTextStyle().bigText(body))
            .setContentIntent(PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE))
            .setAutoCancel(true)
            .setOnlyAlertOnce(true)
            .setTimeoutAfter(midnight - now.toInstant().toEpochMilli())
            .build());
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        SharedPreferences state = state(context);
        if (state.contains("time")) sync(context, state.getString("time", null), state.getString("plan", null));
    }
}
