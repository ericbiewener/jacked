package dev.ebiewener.jacked;

import static org.junit.Assert.*;

import android.Manifest;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.SystemClock;
import android.service.notification.StatusBarNotification;
import android.view.View;
import android.widget.Chronometer;
import android.widget.RemoteViews;
import android.widget.TextView;
import androidx.core.app.NotificationCompat;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.time.Instant;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Assume;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class WorkoutNotificationTest {
    private final Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
    private final NotificationManager manager = context.getSystemService(NotificationManager.class);

    private Notification awaitNotification(long end) {
        long limit = SystemClock.elapsedRealtime() + 5000;
        do {
            StatusBarNotification[] active = manager.getActiveNotifications();
            if (active.length == 1) {
                Notification n = active[0].getNotification();
                if (end == 0 ? "Workout active".equals(n.extras.getString(Notification.EXTRA_TITLE))
                    : n.getTimeoutAfter() > 0 && n.when == end) return n;
            }
            SystemClock.sleep(50);
        } while (SystemClock.elapsedRealtime() < limit);
        throw new AssertionError("Expected one workout notification with deadline " + end);
    }

    private void assertRestContent(RemoteViews content, long end) {
        assertNotNull(content);
        AtomicReference<View> root = new AtomicReference<>();
        InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> root.set(content.apply(context, null)));
        Chronometer clock = root.get().findViewById(R.id.rest_clock);
        assertTrue(clock.isCountDown());
        long expectedBase = SystemClock.elapsedRealtime() + (end - System.currentTimeMillis());
        assertEquals(expectedBase, clock.getBase(), 1000);
        TextView label = root.get().findViewById(R.id.rest_label);
        assertEquals("Rest", label.getText().toString());
    }

    private void assertRestPresentation(Notification rest, long end) {
        assertEquals(R.drawable.ic_workout, rest.getSmallIcon().getResId());
        assertNull(rest.getLargeIcon());
        assertTrue(rest.actions == null || rest.actions.length == 0);
        boolean standardChronometer = Build.VERSION.SDK_INT == 36 && manager.canPostPromotedNotifications();
        assertEquals(standardChronometer, rest.extras.getBoolean(Notification.EXTRA_SHOW_CHRONOMETER));
        if (Build.VERSION.SDK_INT >= 37 || standardChronometer) {
            assertTrue(NotificationCompat.isRequestPromotedOngoing(rest));
            assertTrue(rest.hasPromotableCharacteristics());
            assertNull(rest.contentView);
            assertNull(rest.bigContentView);
        }
        if (Build.VERSION.SDK_INT >= 37) {
            Notification.MetricStyle style = (Notification.MetricStyle) Notification.Builder.recoverBuilder(context, rest).getStyle();
            assertEquals(1, style.getMetrics().size());
            Notification.Metric metric = style.getCriticalMetric();
            assertEquals(style.getMetrics().get(0), metric);
            assertEquals("Rest", metric.getLabel().toString());
            Notification.Metric.TimeDifference clock = (Notification.Metric.TimeDifference) metric.getValue();
            assertTrue(clock.isTimer());
            assertEquals(Notification.Metric.TimeDifference.FORMAT_CHRONOMETER, clock.getFormat());
            assertEquals(Instant.ofEpochMilli(end), clock.getZeroTime());
        } else if (standardChronometer) {
            assertEquals("Rest", rest.extras.getString(Notification.EXTRA_TITLE));
            assertTrue(rest.extras.getBoolean(Notification.EXTRA_CHRONOMETER_COUNT_DOWN));
        } else {
            assertRestContent(rest.contentView, end);
            assertRestContent(rest.bigContentView, end);
        }
    }

    @Test
    public void exactAlarmDeliversExpiryWithoutWebView() {
        Assume.assumeTrue(WorkoutNotification.canScheduleExactAlarms(context));
        long end = System.currentTimeMillis() + 6000;
        try {
            assertFalse(WorkoutNotification.update(context, true, end));
            AlarmManager.AlarmClockInfo next = context.getSystemService(AlarmManager.class).getNextAlarmClock();
            assertNotNull(next);
            assertEquals(end, next.getTriggerTime());
            long limit = SystemClock.elapsedRealtime() + 10000;
            while (context.getSharedPreferences("workout", Context.MODE_PRIVATE).getLong("alertedEnd", 0) != end
                && SystemClock.elapsedRealtime() < limit) {
                SystemClock.sleep(50);
            }
            assertEquals(end, context.getSharedPreferences("workout", Context.MODE_PRIVATE).getLong("alertedEnd", 0));
            assertFalse(WorkoutNotification.update(context, true, end));
        } finally {
            WorkoutNotification.update(context, false, 0);
        }
    }

    @Test
    public void foregroundExpiryAndBroadcastClaimOnlyOneChime() {
        long end = System.currentTimeMillis() - 1;
        try {
            assertFalse(WorkoutNotification.update(context, true, end + 60000));
            // Shortening the current rest to zero must still deliver its chime.
            assertTrue(WorkoutNotification.update(context, true, end));
            new WorkoutNotification().onReceive(context, new Intent().putExtra("end", end));
            assertFalse(WorkoutNotification.update(context, true, 0));
            assertFalse(WorkoutNotification.update(context, true, end));
        } finally {
            WorkoutNotification.update(context, false, 0);
        }
    }

    @Test
    public void replacementSkipAndFinishInvalidatePendingExpiry() {
        if (Build.VERSION.SDK_INT >= 33) {
            InstrumentationRegistry.getInstrumentation().getUiAutomation()
                .grantRuntimePermission(context.getPackageName(), Manifest.permission.POST_NOTIFICATIONS);
        }
        long first = System.currentTimeMillis() + 60000;
        long second = first + 15000;
        try {
            WorkoutNotification.update(context, true, first);
            Notification rest = awaitNotification(first);
            assertTrue(rest.getTimeoutAfter() > 0 && rest.getTimeoutAfter() <= 60000);
            assertNotNull(rest.contentIntent);
            assertRestPresentation(rest, first);

            WorkoutNotification.update(context, true, second);
            Intent stale = new Intent().putExtra("end", first);
            new WorkoutNotification().onReceive(context, stale);
            assertRestPresentation(awaitNotification(second), second);

            WorkoutNotification.update(context, true, 0);
            Notification active = awaitNotification(0);
            assertNull(active.extras.getCharSequence(Notification.EXTRA_TEXT));
            assertNull(active.extras.getCharSequence(Notification.EXTRA_SUB_TEXT));
            assertNull(active.getLargeIcon());
            assertNotEquals(rest.getChannelId(), active.getChannelId());
            assertEquals(NotificationManager.IMPORTANCE_MIN,
                manager.getNotificationChannel(active.getChannelId()).getImportance());
            assertFalse(active.extras.getBoolean(Notification.EXTRA_SHOW_WHEN));
            assertTrue(active.actions == null || active.actions.length == 0);
            assertNotNull(active.contentIntent);
            if (Build.VERSION.SDK_INT >= 36) {
                assertFalse(NotificationCompat.isRequestPromotedOngoing(active));
            }
        } finally {
            WorkoutNotification.update(context, false, 0);
        }
        new WorkoutNotification().onReceive(context, new Intent().putExtra("end", second));
        long limit = SystemClock.elapsedRealtime() + 5000;
        while (manager.getActiveNotifications().length > 0 && SystemClock.elapsedRealtime() < limit) {
            SystemClock.sleep(50);
        }
        assertEquals(0, manager.getActiveNotifications().length);
    }
}
