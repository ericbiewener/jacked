# Android PWA verification

## Browser results · November 28, 2026

The production app includes its manifest, 192 px and 512 px icons, service worker, fonts and shell assets. Installed Chrome on macOS ran the following tests with a Pixel-sized mobile viewport. No physical Android device appeared in Android Debug Bridge during this run.

| Condition                                 | Observed result                                                                                                                                                            |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Offline after one online load             | A routine started, Quick Add and set logging worked, and the app reopened with its saved rows and drafts.                                                                  |
| Reload immediately after recording a set  | The set survived reload and clearing. Reconnection produced one server record linked to the correct occurrence.                                                            |
| Foreground, offline, notifications denied | The countdown reached “Rest ended.” The Web Audio engine scheduled both tones of the expiry chime. Actual speaker output awaits a handset check.                           |
| Adjust, skip and replace a rest           | Adjusting changed the deadline. Skipping removed the countdown. The next set started a new countdown.                                                                      |
| Reload after expiry                       | The ended state returned and the app did not replay the chime.                                                                                                             |
| Notifications granted                     | Chromium exposed one tagged workout notification. It showed the end time during rest, updated after adjustment, returned to active after a skip, and disappeared on clear. |
| Desktop and mobile layouts                | The deployed sign-in and workout screens fit 1440 px and 390 px viewports without horizontal overflow.                                                                     |

## Physical handset checks

Install the app from Chrome on Android and record the phone model, Android version, Chrome version and sound settings with the results. These checks remain open.

1. With sound enabled and notifications denied, complete a set in the foreground. Check the audible chime and ended state. Repeat in airplane mode.
2. Background the installed app during a rest. Return before the deadline and again after expiry. Compare the displayed time with the original deadline.
3. Lock the phone during a rest. Check locked-screen audio, then unlock before and after the deadline. Repeat offline.
4. Grant notifications in Settings. Check the ongoing notification, the displayed end time, tap-to-open, expiry sound, adjustment, replacement, skip and clear in each device state.
5. Enable and disable Keep screen awake during a workout. Background and restore the app. Verify one-handed entry, collapse controls and the timer with the numeric keyboard open.

The app requests a screen wake lock when visible and reacquires it on return. The workout notification displays a rest end time. Android controls its presentation, sound, dismissal and background execution. A suspended page recovers the countdown from the stored deadline when it runs again. Exact locked-screen alarms and a continuously ticking system notification depend on platform support. [Chrome notification scheduling](https://developer.chrome.com/docs/web-platform/notification-triggers)
