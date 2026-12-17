package dev.ebiewener.jacked;

import static org.junit.Assert.*;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.SystemClock;
import android.service.notification.StatusBarNotification;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class PTReminderTest {
    private final Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
    private final NotificationManager notifications = context.getSystemService(NotificationManager.class);

    @Test
    public void skipsCompleteDaysAndKeepsLocalTimeAcrossDaylightSaving() throws Exception {
        ZoneId zone = ZoneId.of("America/Los_Angeles");
        ZonedDateTime sunday = ZonedDateTime.of(2026, 3, 8, 0, 15, 0, 0, zone);
        LocalTime time = LocalTime.of(18, 30);
        JSONObject exercise = new JSONObject().put("name", "Wall sit").put("days", 1);
        JSONArray plan = new JSONArray().put(exercise);
        assertEquals(0, PTReminder.nextAlarm(new JSONArray(), time, sunday));
        assertEquals(sunday.with(time).toInstant().toEpochMilli(), PTReminder.nextAlarm(plan, time, sunday));
        exercise.put("completedAt", sunday.toInstant().toEpochMilli());
        assertEquals("", PTReminder.remaining(plan, sunday.toLocalDate(), zone));
        assertEquals(sunday.plusWeeks(1).with(time).toInstant().toEpochMilli(),
            PTReminder.nextAlarm(plan, time, sunday));
        exercise.put("days", 127);
        assertEquals(sunday.plusDays(1).with(time).toInstant().toEpochMilli(),
            PTReminder.nextAlarm(plan, time, sunday));
        exercise.remove("completedAt");
        assertEquals(sunday.with(time).toInstant().toEpochMilli(), PTReminder.nextAlarm(plan, time, sunday));
    }

    private Notification awaitReminder(String body) {
        long limit = SystemClock.elapsedRealtime() + 3000;
        do {
            boolean visible = false;
            for (StatusBarNotification item : notifications.getActiveNotifications()) {
                Notification n = item.getNotification();
                if (!PTReminder.CHANNEL.equals(n.getChannelId())) continue;
                visible = true;
                if (body != null && body.equals(n.extras.getString(Notification.EXTRA_TEXT))) return n;
            }
            if (body == null && !visible) return null;
            SystemClock.sleep(50);
        } while (SystemClock.elapsedRealtime() < limit);
        throw new AssertionError("Expected PT reminder body " + body);
    }

    @Test
    public void receiverUsesLatestPlanAndIgnoresStaleBroadcasts() throws Exception {
        if (Build.VERSION.SDK_INT >= 33) {
            InstrumentationRegistry.getInstrumentation().getUiAutomation()
                .grantRuntimePermission(context.getPackageName(), Manifest.permission.POST_NOTIFICATIONS);
        }
        SharedPreferences state = context.getSharedPreferences(PTReminder.CHANNEL, Context.MODE_PRIVATE);
        PTReminder.sync(context, null, null);
        ZonedDateTime now = ZonedDateTime.now().truncatedTo(ChronoUnit.MINUTES);
        long deadline = now.toInstant().toEpochMilli();
        JSONObject first = new JSONObject().put("name", "Wall sit").put("days", 127).put("completedAt", deadline);
        JSONObject second = new JSONObject().put("name", "Calf raise").put("days", 127);
        JSONArray plan = new JSONArray().put(first).put(second);
        String time = now.toLocalTime().toString();
        try {
            PTReminder.sync(context, time, plan.toString());
            state.edit().putLong("next", deadline).apply();
            PTReminder receiver = new PTReminder();
            receiver.onReceive(context, new Intent());
            Notification reminder = awaitReminder("Calf raise");
            assertNotNull(reminder.contentIntent);
            assertTrue((reminder.flags & Notification.FLAG_AUTO_CANCEL) != 0);
            assertTrue(state.getLong("next", 0) > deadline);

            second.put("completedAt", deadline);
            PTReminder.sync(context, time, plan.toString());
            awaitReminder(null);
            second.remove("completedAt");
            PTReminder.sync(context, time, plan.toString());
            receiver.onReceive(context, new Intent());
            assertNull(awaitReminder(null));
            PTReminder.sync(context, null, null);
            receiver.onReceive(context, new Intent());
            assertFalse(state.contains("next"));
        } finally {
            PTReminder.sync(context, null, null);
        }
    }
}
