# Android verification

## Capacitor app

Install the APK using the [Android build instructions](README.md#android-app). Tap **Open** in the Android installer. In Jacked, enable workout notifications in Settings, start the Upper body demo routine, and complete the first bench press set. Look for Jacked’s icon, the label **Rest**, and one ticking countdown. Tap the notification to return to the workout.

If a notification shows “Rest ends at” and its settings identify Chrome, that workout is running in the browser. Open Jacked from the Android app drawer and sign in there. The browser and the APK each keep their own active rest timer.

Android updates the displayed seconds from the saved rest deadline while Jacked is in the background. Android 17 uses the system timer layout and its stopwatch typography. With Live Updates enabled, Android 16 uses the standard notification chronometer beside the app name. Both versions support a countdown beside the status-bar clock when you switch apps. Android 15 and earlier, and Android 16 with Live Updates disabled, show a large countdown in the shade. [Android timer layouts](https://developer.android.com/develop/ui/views/notifications/metric-style) · [Android Live Updates](https://developer.android.com/develop/ui/views/notifications/live-update)

Tapping the status-bar countdown shows the rest notification. Tap that card to open the active workout. Android handles the first tap in System UI. [Android status-bar chip implementation](https://android.googlesource.com/platform/frameworks/base/+/android17-release/packages/SystemUI/src/com/android/systemui/statusbar/chips/ui/viewmodel/OngoingActivityChipViewModel.kt#100)

Adjusting a rest or completing another timed set updates the deadline. Skipping it restores the **Workout active** notification. Its **Workout status** channel uses minimum importance. On Android 17 the default row in the shade shows the icon and that single line. Expanding it reveals the app name. Finishing the workout or signing out dismisses it. The countdown notification has a system timeout at the deadline. Lock-screen visibility follows the device's notification settings.

On Android 12 and later, **Settings → Rest timer sound** in Jacked opens the system **Alarms & reminders** access screen when access is off. Granting access also upgrades a pending rest. Jacked schedules the rest as a system alarm clock and plays a short two-tone chime at alarm volume, including when the workout notification is disabled. Android may show Jacked as the next alarm during a rest. With access off, Jacked still chimes in the foreground and schedules a best-effort wake-up alarm in the background. [Android alarm scheduling](https://developer.android.com/develop/background-work/services/alarms)

The native regression tests cover the notification layout, replacement, stale expiry, skip, finish, and duplicate chimes. The system alarm delivery test runs when the test device grants Jacked exact alarm access. Run `./gradlew connectedDebugAndroidTest` from `android/` with a test device connected after syncing web assets.

For APK 1.0.13 on the Android 17 emulator, a four-second foreground rest played once with notification and alarm access both off. Granting alarm access during a second rest replaced the pending alarm with an exact wake-up alarm. With the screen asleep and the app process killed, Android restarted the process and recorded chime playback 253 ms after the deadline. Reopening the workout left the expired timer dismissed and the playback count unchanged. Speaker output on a physical phone remains unverified.

For APK 1.0.2, a demo workout on Android 17 showed one Jacked icon, **Rest**, and a single large countdown in the shade. With Settings open, the status-bar chip ticked from 01:25 to 01:22. Android 16 also showed a ticking chip, and Android 15 showed a single large timer in the shade. Skipping the rest removed its notification on all three emulators.

For APK 1.0.1, a cancelled Google sign-in using production Supabase Auth returned to the Android callback and opened Jacked on the emulator. Android identified `dev.ebiewener.jacked` as the notification owner. With the app in the background, the countdown in the notification body changed from 01:28 to 01:24 alongside the Jacked icon. The same layout was visible in the collapsed notification and on the lock screen with silent notifications enabled.

On November 30, 2026, an Android 15 emulator ran the debug APK in airplane mode. A set started the in-app timer before notification permission was granted. Enabling notifications during the rest displayed the current deadline, and adding 15 seconds moved the system deadline by exactly 15 seconds. With Jacked in the background, the notification shade showed 01:39 and then 01:36. A tap returned from Settings to Workout. Skip restored the between-rest notification, a short rest expired in the background, and finish cleared the notification. After Android killed the background process during another rest, tapping the notification reopened the workout with 1:08 remaining. With Android configured to show silent notifications on the lock screen, the locked emulator displayed 00:34 and then 00:29. Physical handset checks remain open.

### PT reminders

In the demo, enable physical therapy for two exercises. Log a set of one of them, then turn on **Settings → PT reminder** and choose a time a few minutes ahead. Leave Jacked. Only the unfinished exercise should appear. Tap the notification to open PT. Repeat on another day with both exercises done before the chosen time and check that no reminder appears.

On the Android 17 emulator with alarm access, the reminder appeared at the selected minute after Android killed the background app process. It named the pending exercise, opened the PT tab on tap and scheduled the next day. Native tests also cover completion, weekday selection, daylight saving time, cancellation and stale broadcasts.

## PWA browser results · November 28, 2026

The production app includes its manifest, 192 px and 512 px icons, service worker, fonts and shell assets. Installed Chrome on macOS ran the following tests with a Pixel-sized mobile viewport. No physical Android device appeared in Android Debug Bridge during this run.

| Condition                                 | Observed result                                                                                                                                                                      |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Offline after one online load             | A routine started, Quick Add and set logging worked, and the app reopened with its saved rows and drafts.                                                                            |
| Reload immediately after recording a set  | The set survived reload and clearing. Reconnection produced one server record linked to the correct occurrence.                                                                      |
| Foreground, offline, notifications denied | The countdown disappeared at expiry. The Web Audio engine scheduled both tones of the expiry chime. Actual speaker output awaits a handset check.                                    |
| Adjust, skip and replace a rest           | Adjusting changed the deadline. Skipping removed the countdown. The next set started a new countdown.                                                                                |
| Reload after expiry                       | The timer stayed dismissed and the chime played only once.                                                                                                                           |
| Notifications granted                     | Chromium exposed one tagged workout notification. It showed the end time during rest, updated after adjustment, returned to active after a skip or expiry, and disappeared on clear. |
| Desktop and mobile layouts                | The deployed sign-in and workout screens fit 1440 px and 390 px viewports without horizontal overflow.                                                                               |

## Physical handset checks

Install the app from Chrome on Android and record the phone model, Android version, Chrome version and sound settings with the results. These checks remain open.

1. With sound enabled and notifications denied, complete a set in the foreground. Check the audible chime and automatic dismissal of the timer. Repeat in airplane mode.
2. Background the installed app during a rest. Return before the deadline and again after expiry. Compare the displayed time with the original deadline.
3. Lock the phone during a rest. Check locked-screen audio, then unlock before and after the deadline. Repeat offline.
4. Grant notifications in Settings. Check the ongoing notification, the displayed end time, tap-to-open, expiry sound, adjustment, replacement, skip and clear in each device state.
5. Enable and disable Keep screen awake during a workout. Background and restore the app. Verify one-handed entry, collapse controls and the timer with the numeric keyboard open.

The app requests a screen wake lock when visible and reacquires it on return. The workout notification displays a rest end time. Android controls its presentation, sound, dismissal and background execution. A suspended page recovers the countdown from the stored deadline when it runs again. Exact locked-screen alarms and a continuously ticking system notification depend on platform support. [Chrome notification scheduling](https://developer.chrome.com/docs/web-platform/notification-triggers)
