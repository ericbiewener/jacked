# Personal Gym Workout Tracker — Feature Specification

## 1. Product overview

Build a mobile-first web application for tracking strength training at the gym. The primary device is an Android phone, and the app should be installable as a progressive web app (PWA).

The app is centered on reusable exercises and routines, with minimal interaction required to record sets. A user should be able to select a routine, see exactly what they did the last time they performed each exercise, and complete an unchanged set with a single tap.

**A workout contains an ordered list of exercise occurrences.** For example, bench press → row → bench press has three entries. Both bench press entries refer to the same exercise in the library, and each has its own sets starting at set 1. The app saves each set to its occurrence as soon as it is completed. Clearing the active workout preserves the recorded session.

### Technology requirements

- Web application with responsive, mobile-first layouts.
- Supabase PostgreSQL database accessed through Supabase's client/data API.
- Supabase Auth with Google sign-in.
- All user data is private to its owner. Synced exercises, routines, workouts, sets, and settings are accessible across the user's devices. Draft inputs, the active screen, and the rest countdown stay on the device where the workout is open.
- Installable PWA with offline support.
- Use React with Radix Primitives for the UI. Host the app on Cloudflare. Branding is open.

## 2. Core concepts

| Concept | Description | Persistence |
| --- | --- | --- |
| Exercise | Reusable definition of a particular movement, such as bench press or plank. | Supabase |
| Routine | Named, ordered collection of exercises. | Supabase |
| Combo routine | Named, ordered list of links to regular routines with optional superset partners for each link. | Supabase |
| Workout | A recorded gym session containing an ordered list of exercise occurrences. It can originate from a routine or start empty. | Supabase, with local offline queue when necessary |
| Exercise occurrence | One entry in a workout, with its own ID, position, reference to a library exercise, and set rows. The same exercise can appear at multiple positions. | Supabase, with local offline queue when necessary |
| Current workout screen | Displays the workout's occurrences and holds draft set inputs and interaction state. | Restored locally on reload. Previous workouts can be resumed to add exercises or sets. |
| Completed set | A recorded weight and rep count or duration, belonging to one exercise occurrence and numbered within it. | Supabase, with local offline queue when necessary |
| User settings | Preferences such as rest duration between sets. | Supabase |
| Rest timer | Countdown triggered by completing a set. | Client-side runtime state, recoverable locally |

An exercise can belong to any number of routines. Its history follows the exercise and selected machine across routines, Quick Add and PT.

## 3. Hosting, authentication and user data

- Hosting on Cloudflare. See /Users/ebiewener/Repos/Personal/sonic-pulse for prior art on Cloudflare hosting integration. Use the `cf` CLI
- Sign in using Google through Supabase Auth.
- Retain the authenticated session across normal reloads and app restarts when possible.
- Support signing out.
- Each user has their own isolated exercise library, routines, exercise history, settings, images, and quick-add recency.
- Enforce ownership in Supabase with row-level security (RLS) for all user-owned tables and appropriate access policies for exercise images.
- A signed-in user must not be able to read or modify another user's data, even by querying the data API directly.
- Do not expose database service-role credentials to the browser.
- Keep local caches, active workout state, and offline changes separated by authenticated user. Signing out must not expose that user's data to a subsequent account.

## 4. Exercise library

### 4.1 Exercise definition

Users can create and manage their own exercises. Each exercise contains:

| Field | Requirements |
| --- | --- |
| Name | Required, human-readable exercise name. |
| Subtitle | Optional text shown beneath the exercise name during a workout. |
| Image | Optional representative image of the exercise. |
| Demo video URL | Optional link to a demonstration video. |
| Tracking type | Either repetitions or timed. Defaults to repetitions. |
| Machines | Optional named choices for an exercise. Each machine has its own set history. |
| Muscle groups | Optional tags for Chest, Back, Arms, Legs, Core, and Shoulders. An exercise can have any combination of these tags. |
| Notes | Optional persistent free-text notes, such as machine settings, seat height, form cues, or grip position. |
| Rest duration override | Optional exercise-specific rest duration; otherwise inherits the user's global preference. |

Exercise names are displayed in routines, the exercise library, the workout screen, and exercise history.

For images, provide a way to attach an image and display a thumbnail (for example, with Supabase Storage). For demo videos, accepting a URL and opening the linked video is sufficient; embedded video playback is not required.

### 4.2 Tracking types

| Exercise type | Values recorded for each set |
| --- | --- |
| Repetitions | Weight and number of reps |
| Timed | Weight and duration |

Timed exercises, such as planks, still support weight because the movement may be weighted.

- Use the weight field for both types.
- A blank weight records zero for a bodyweight movement.
- Rep counts must be positive whole numbers; durations must be positive and stored in a consistent unit (seconds).
- Allow decimal weights.
- A timed exercise must not require or display a reps field; a repetition exercise must not require or display a duration field.
- A set's recorded tracking type must remain interpretable if its exercise definition is changed later. Do not silently convert reps into seconds or destroy historical values.

### 4.3 Exercise management

- Create an exercise.
- Browse and search the full exercise library.
- Filter by muscle group in the library, Quick Add, and the routine and superset pickers. Selecting **All** clears the group filter and keeps the current name search.
- View an exercise's details, notes, image, demo link, and history.
- Edit an existing exercise.
- Add, rename or remove machines in the exercise editor. Renaming keeps the machine's history. Removing a machine hides it from new sets and leaves its history available. Adding the same name again restores that machine.
- Archive obsolete exercises. Keep their details and history accessible, and exclude them from Quick Add and the picker for new routine entries.
- Allow an existing exercise to be added to multiple routines without duplicating its definition or splitting its history.

## 5. Routine management

A routine is a reusable template for populating the workout screen. For example, a user may create separate back, chest, shoulder, or leg routines.

### Required functionality

- Create a named routine.
- View the list of routines.
- Add exercises from the existing exercise library, including the same exercise more than once.
- Remove exercises from the routine.
- Put the move up, move down, and remove controls on the same row as the exercise name.
- Rename and edit routines.
- Duplicate an existing routine, including its exercise order.
- Delete routines without deleting exercises or recorded exercise history.
- Select a routine to start a workout.
- When finishing or switching workouts, compare the changes that saving would make to the current routine. Show the optional update checkbox only when the exercise list, order, superset membership, or superset rest choices would change. List those changes in the dialog before the user decides. Logging sets and hiding exercises for this session do not change the routine.
- When the workout started empty, came from a combo, or its source routine has been deleted, offer to save it as a new regular routine.

Starting a routine creates a new workout with one occurrence per unarchived entry, in template order. Each occurrence gets a new ID. The routine editor flags archived entries. Starting the routine skips those entries and preserves the template, even when every entry is archived. Editing a template is a separate, explicit operation.

Routine count and exercise count should not be artificially limited.

### Combo routines

In **Routines → + → Combo routine**, name the combo and add one or more regular routines in the order you want to perform them. You can repeat a routine, move it up or down, or remove it. You can also create or select a combo when planning a day.

Under **Customize exercises**, choose **Create superset** beside a standalone exercise. Add one or more partners from the exercise library, arrange the group, and choose **Rest after** or **Off**. The linked exercise must remain in the group. **Reset** removes the partners and restores the linked exercise. Save the combo to keep the changes.

Use **PT only** to find exercises marked for physical therapy. The combo includes those partners every time it runs. Sets logged in the workout count toward PT on scheduled days.

Each pairing belongs to one link and one entry in the linked routine. Reordering either keeps the pairing, even if the same exercise or routine appears twice. Editing a linked routine updates the preview and future workouts, including scheduled workouts. Workouts already started keep their original order, groups and sets.

- Removing an entry from the linked routine drops its pairings in every combo. Adding the exercise again starts fresh. Removing one link drops only that link's pairings.
- Archiving a linked exercise hides its whole group. Archiving a partner skips that partner. Unarchiving restores the pairing.
- Supersets defined in a linked routine stay together. If a linked exercise joins one, the combo editor flags its added partners as paused. They return when the linked exercise stands alone again, unless you reset the pairing.
- Duplicating a combo copies its links and customizations independently. Deleting a combo leaves its sources intact. Deleting a source removes its links and their customizations from every combo after the confirmation names the affected combos. The exercise library and workout history stay intact.

## 6. Current workout

### 6.1 Lifecycle

A workout persists its exercise occurrences and their order, including occurrences with no completed sets. The active workout screen keeps draft set inputs and display state, such as collapsed sections, locally.

- Selecting a routine starts a new workout with its unarchived entries in order.
- Alternatively, start an empty workout and add exercises manually.
- Assign a stable workout ID at creation and a stable occurrence ID whenever an exercise is added. Save the workout and its ordered occurrences automatically, queuing changes locally while offline.
- Store the owner, original start timestamp, optional end timestamp, elapsed duration in seconds, and optional originating routine ID. Starting or explicitly resuming the workout opens a timed interval. Clearing or replacing it closes that interval and saves the cumulative duration. The original start timestamp stays fixed.
- Show the cumulative wall-clock time spent in active intervals, including the current interval. Use timestamps so backgrounding, closing the app, or reloading preserves the running clock. Count any overlapping intervals only once. Forty minutes on Monday and five more after resuming on Tuesday total 45 minutes.
- The user can leave the workout screen, return to it, reload the page, or restart the installed app without losing the active workout's layout or in-progress set rows.
- No Finish Workout, Submit Workout, or Save Workout action is necessary to persist data.
- Each completed set is saved to its occurrence at the time of completion. Provide a **Saved workouts** list with a **Resume** action for every workout, including those with zero completed sets. Resuming restores all saved occurrences in order with their completed sets. Viewing history or correcting a set keeps the workout clock as it was.
- Canceling or clearing a workout empties the current workout screen and discards its uncompleted local rows.
- Canceling or clearing preserves the workout, its saved occurrences, and all completed sets, including records still waiting to sync.
- Starting a routine or an empty workout creates a new workout ID. Resuming uses the saved workout's ID. When either action replaces the active workout, close its interval and make clear to the user if uncompleted input will be discarded.

The app can be closed at any point without losing the exercise order or sets already recorded.

### 6.2 Workout layout

Workouts open in a full-screen view of the first visible exercise. An empty workout opens this view after the first Quick Add. **Next exercise** and **Previous exercise** move through the workout in order, keeping each superset together. On the last exercise, **Finish Workout** replaces **Next exercise**.

**Minimize exercise** opens the overview. Use the expand icon on any exercise or superset to focus on it. The selected view and exercise survive reloads on this device. Focusing an exercise leaves the overview's collapsed sections unchanged.

The overview displays each visible exercise occurrence in workout order with the following details and controls.

- Exercise name, optional subtitle, and image thumbnail if available.
- A segmented machine selector when the exercise has machine options. Each occurrence starts on the first option. Switching machines restores that machine's drafts and suggestions. Completed sets keep the machine used when logged.
- Access to exercise notes, history, and demo video.
- A list or table of set rows.
- Controls to add and remove sets.
- Controls to reorder or remove the exercise from the current workout.
- A way to collapse and expand finished exercises to reduce scrolling.

Each set row shows its set number, weight, reps or duration, and a completion button. Set numbering starts at 1 for each occurrence. The first unfinished set is current. Later unfinished sets stay visible at reduced opacity with all controls disabled. Completing or removing the current set enables the next one. Undoing a completion makes the earliest unfinished set current again. Moving an occurrence moves all its rows together.

The workout screen must support fast one-handed use on a phone: large tap targets, readable inputs, an appropriate numeric keyboard, and little unnecessary navigation.

### 6.3 Initial set count

- Create rows from 1 through the highest recorded set number in the performance selected in section 6.4. If only sets 1 and 3 were completed, show three rows. Row 2 suggests the weight from set 3 and leaves reps or duration blank.
- Start with one blank row when the exercise has no matching history.
- A user can add rows at any time or remove the current unfinished row without altering the routine template.

### 6.4 Prior performance values (critical)

Routine entries and Quick Add use the same history lookup when adding an exercise.

1. Consider workouts with an original start time earlier than the current workout's original start. Use synced history together with this user's locally queued completions, corrections, and deletions.
2. Keep only completed sets for the same library exercise, machine and tracking type. Sets with no machine match only other sets with no machine. Select the workout with the latest start time among those with a match.
3. In that workout, select the occurrence with the latest matching set completion time. Use its matching sets as the historical defaults. A later correction preserves the set's original completion time.

Initially suggest the weight from the highest-numbered matching set in that occurrence for every row. During the workout, a weight entered or recorded on a set becomes the default for later sets on that machine in the same exercise occurrence until another weight is entered. Match reps or duration by set number. Prefill the suggested weight so it can be selected, replaced, or cleared. Show suggested reps or seconds as a placeholder. Tapping the completion button accepts the displayed values.

For example, if the previous bench press performance consisted of:

| Set | Weight | Reps |
| --- | ---: | ---: |
| 1 | 100 lb | 10 |
| 2 | 80 lb | 6 |

then starting the exercise again should display:

| Set | Weight input (default visible) | Reps input (default visible) | Complete |
| --- | ---: | ---: | --- |
| 1 | 80 | 10 | ☐ |
| 2 | 80 | 6 | ☐ |

- A different routine containing bench press must display the same latest bench press history.
- The user can override either default by entering a new value.
- If the exercise has no matching performance, start with both fields empty.
- Snapshot the previous performance when the exercise starts so its reps or duration remain available for each set.
- When the user adds another set, copy the preceding row’s weight and leave reps or duration empty.

A number explicitly entered by the user takes precedence over the displayed historical default for that field.

### 6.5 Completing a set

A set can be completed in either of two ways:

1. **Tap the completion checkbox/button.** Accept the explicitly entered value for each field where provided, otherwise accept its displayed default. If both effective values are valid, mark the set completed and record it.
2. **Enter reps or seconds.** After a 750 ms pause in typing, a positive whole number completes the set using the displayed weight, or zero if the weight is blank. Pressing Enter or leaving the row completes it immediately. Moving to the weight field cancels the delay so the user can finish editing the row.

Each timed exercise shows one **Start stopwatch** button on its first unfinished set. In a superset, the button appears only on the exercise’s unfinished set in the active round. Starting it opens a fullscreen stopwatch with the exercise name, set number, and elapsed time. **Stop stopwatch** returns to the workout and fills that set’s seconds field with whole seconds, with a minimum of one. The duration stays editable until the set is completed. The running stopwatch and its result survive navigation and reloads on the same device.

A historical placeholder alone never triggers automatic completion. Show a validation error when the user taps completion with invalid values or a missing rep count or duration.

Upon completion:

- Resolve the final values and persist a completed set for this occurrence immediately, or queue it durably when offline.
- Record its set number and completion time.
- Show the row as completed.
- Apply the rest setting for this exercise or its superset (section 7.1).
- Do not require subsequent workout submission.

Completing the same row twice, rapid tapping, re-rendering, or retrying synchronization must not create duplicate records or trigger duplicate rest timers.

### 6.6 Adding, removing, undoing, and editing

- Add more set rows during a workout.
- Remove the current unfinished set row. Removing, undoing, or deleting a set preserves the numbers of the other recorded sets.
- Undo a completed set; this must explicitly reverse/remove that set's history record (or cancel its queued write), restore the editable row, and avoid leaving a duplicate when the row is completed again.
- Allow correcting the weight or reps/duration of a completed set, updating the existing record rather than creating a new one.
- Reorder occurrences with their IDs and sets intact.
- Remove an occurrence with no recorded sets from the workout. If it has recorded sets, hide it on this device for the rest of the current session, including after reload. Keep its position and sets in the saved workout. Explicitly resuming the workout shows it again.
- A completed set can be removed from history only through an intentional undo or delete action.
- Editing a past/completed set is a correction, not a new exercise event; it should not automatically start another rest timer.

### 6.7 Quick-add exercises

Allow adding an exercise to the current workout from an easily accessible Quick Add action.

- Quick Add opens the **full library of unarchived exercises**.
- It is a scrollable and searchable/filterable list of all available user exercises.
- Default ordering is by most recent successful quick-add action, newest first.
- Exercises that have never been quick-added appear afterward (alphabetical order is a suitable tie-breaker).
- The recency ordering survives reloads and future workouts; persist per-user quick-add timestamps.
- Each selection appends a new occurrence to the workout and updates the exercise's quick-add recency, even if the exercise is already in the workout.
- Initialize the added exercise using the same global exercise history behavior as a routine exercise.
- Adding, reordering, or removing workout exercises affects only the workout until the user chooses to update the routine at finish.

## 7. Rest timer

### 7.1 Settings and effective duration

Provide a user setting for the default amount of rest between sets. Persist it in Supabase. Provide an optional override for individual exercises.

Determine the timer duration for a completed set using:

1. The exercise-specific override, if configured.
2. Otherwise, the current global default rest duration.

The first-use default is 90 seconds. The user can change it in Settings.

In the routine editor or active workout, **Create superset** groups two or more exercise occurrences into one card. Choose exercises already in the list or add them from the library. Each round has one set per exercise. The initial round count uses the highest set number from any member’s matching history and defaults to one.

The focused view shows all rounds together and marks the first unfinished set **Up next**. Only the first unfinished round accepts new sets. The overview shows one round at a time, advances after a completed round and keeps the final round visible when complete. Previewing a later round leaves its sets dimmed and disabled. In both views, **Add round** appends a round for all members and earlier sets remain available for corrections. Moving the card moves its members together. Editing or ungrouping preserves their sets.

A superset’s **Rest after** defaults to the first exercise in each round. Choose another member or **Off** in the superset editor. Only the chosen member starts rest, using its exercise-specific duration or the global default. Logging the other members leaves the current countdown running. The grouping and rest choice carry over when resuming a workout, saving it as a routine, or duplicating a routine.

### 7.2 Timer behavior

- Completing a standalone set starts rest, including exercises added with Quick Add. In a superset, completing the selected rest exercise starts the countdown.
- Start even if the user is offline; synchronization must not delay it.
- Use one active rest countdown at a time. Completing another timer-enabled set replaces the countdown using that set's applicable duration.
- Keep the countdown visible within the app, regardless of which exercise the user is viewing.
- Show remaining time in a readable minutes-and-seconds format.
- Offer controls to adjust the remaining time or skip the current rest. An adjustment updates the deadline for this countdown only. Skipping cancels the deadline and its alert.
- At expiry, dismiss the countdown automatically and clear its saved deadline. In the foreground, sound the in-app alert once, including while offline.
- Persist the deadline locally so that foreground/background transitions, page reloads, and app restoration can recover the correct remaining time.
- Calculate remaining time from the deadline rather than assuming JavaScript interval callbacks will execute precisely in the background.
- If undoing the set that just started the active timer, cancel that timer unless a newer set has already replaced it.
- Clearing or replacing the active workout stops its rest countdown and cancels its pending alert.

### 7.3 Android notification and background operation

Ship the installed PWA for the first release. It must provide an in-app countdown and foreground expiry alert, including when notification permission is denied. On return from suspension, show the countdown only if time remains before the saved deadline.

- Explain why workout notifications are useful when requesting permission.
- Where supported, maintain one notification for the active workout. Tapping it returns to that workout. Between rests it shows that the workout is active. During rest it shows a live countdown if supported, or the time rest ends.
- Update the notification when the timer is adjusted or replaced. After a skip or expiry, show the active workout between rests. Dismiss its notification on clear, and update it for the new workout on replacement. Use background expiry alerts where the device can deliver them reliably. Respect device sound settings.

Test on a physical Android phone with the PWA installed. Record what happens in the foreground, in the background, and with the phone locked, including offline and with notification permission denied. The PWA can ship with documented platform limits on persistent notifications, live system countdowns, or locked-screen audio once the foreground alert and deadline recovery pass.

### 7.4 Screen wake behavior

- Support keeping the device screen awake during an active workout, where the platform permits it.
- Provide an option to disable this behavior.
- Release the screen wake lock when no longer needed, and recover it after visibility changes if applicable.

## 8. Exercise history

### 8.1 Recording and retrieving history

Each recorded set carries enough information to support chronological history and the next-use defaults:

- Unique set record ID.
- Owner/user ID.
- Exercise occurrence ID, referencing the workout entry that supplies the workout ID, exercise ID, and position.
- Set number within that occurrence.
- Machine ID when a machine is selected.
- Weight and weight unit (or equivalent canonical weight representation).
- Tracking type and reps or duration.
- Timestamp of completion.

History must be independent of routines, but associated with workouts. The same exercise added in a different routine or via Quick Add uses the same history.

An **exercise performance** consists of the completed sets for one occurrence. The library exercise ID connects performances across workouts and across repeated entries within a workout.

- Preserve the workout and occurrence IDs across reloads.
- Select historical defaults using the workout, machine, tracking type, and occurrence rules in section 6.4.
- Show completed sets in set order, including when a previous performance contained fewer sets than the current one.
- Do not create history records for uncompleted rows.
- If a performance only has some sets completed, those completed sets are still valid history.

### 8.2 History view and corrections

Each exercise has a history screen, reachable from the exercise library and workout screen.

- Show the full chronological history grouped by workout. Within each workout, show repeated performances separately in their saved workout order.
- Filter both the session summary and history by machine. Keep earlier unassigned sets under **No machine** and allow assigning or changing a machine when correcting a set.
- Show dates/times, set numbers, weight, reps or duration, and the associated unit.
- Allow editing and explicitly deleting previously recorded sets.
- Correct the affected record without changing unrelated history.
- Show completed sets in history immediately, including during an active workout. Apply corrections and deletions when selecting future historical defaults.

## 9. User settings and units

Persist settings per authenticated user.

| Setting | Behavior |
| --- | --- |
| Default rest duration | Used unless the exercise has its own override. |
| Weight unit | Pounds (lb) or kilograms (kg), used for input, historical suggestions, and recorded sets. |
| Keep screen awake | Enable or disable wake-lock behavior during a workout. |
| PT reminder | Opt in on this device and choose a local time. List only exercises scheduled today with no sets logged today in PT or a workout. Skip empty lists. Tapping the notification opens PT. |

Switching between pounds and kilograms must not change the physical meaning of historical records. Convert values for display as appropriate or retain the original input unit and normalize when needed. Historical suggestions must display in the currently selected unit. Avoid unintended rounding drift when changing units or correcting records.

Notification permission and device-specific capabilities should be presented clearly. The global rest duration and unit preferences should sync across devices.

## 10. Offline support and synchronization

A gym may have unreliable connectivity; the app should remain usable without a constant network connection.

- Cache the web application and the authenticated user's available exercise library, routines, settings, and the history needed for offline set counts and suggestions in sections 6.3 and 6.4.
- After initial online setup, allow reopening the installed app offline and selecting a cached routine.
- Permit adding exercises from the cached library and logging sets while offline.
- Persist workouts, timing intervals, occurrence additions, reorders and removals, and completed-set changes locally (e.g. in IndexedDB) before considering them safely recorded.
- Preserve pending writes across reloads, app restarts, workout clearing, and routine changes.
- Synchronize automatically with Supabase when connectivity returns, including corrections and explicit deletions. Create the workout before its occurrences and each occurrence before its completed sets.
- Use stable client-generated IDs for workouts, occurrences, and sets so retries preserve order and create each record only once.
- Distinguish pending synchronization from successful remote persistence. Show understandable errors and permit recovery if a write fails.
- Never discard unsynced set records just because the user canceled the current workout.
- Refresh cached server data as needed after reconnecting without overwriting newer pending local changes.
- Merge independent changes from different devices, including edits to different fields of the same set. If both devices change the same value differently, retain both versions and let the user choose which to keep. A deletion concurrent with an edit to that set also needs user resolution.
- Keep queues scoped to the correct user; do not sync a previous account's records using another account's credentials.
- If authentication must be refreshed while offline, preserve pending data until the same user can authenticate and sync again.

Full offline management of exercise/routine definitions and settings is desirable but set tracking and routine access are the essential offline workflow. Previously uncached images and external demo videos may require connectivity.

## 11. Application views

The exact navigation and visual design are open to implementation, but the following functionality must be accessible.

| View | Core responsibilities |
| --- | --- |
| Sign in | Google authentication. |
| Routines | List, create, edit, duplicate, delete, select routine, start empty workout. |
| Routine editor | Select, reorder, and remove exercises or linked routines. Customize and reset combo supersets. |
| Workout | Ordered exercise entries, set inputs and completion, reordering, Quick Add, timer. |
| Saved workouts | Find and resume a previous workout, including a workout with zero sets. |
| Exercise library | Browse/search exercises and open exercise creation or editing. |
| Exercise detail/editor | Definition, image, video, notes, tracking type, rest override, access to history. |
| Exercise history | Recorded performances grouped by workout, with set correction and deletion. |
| Settings | Rest duration, units, wake lock, notification status, sign out. |

Design for mobile use first. The layout should still work on larger screens. Prioritize the current workout screen and reduce the number of taps required to log sets.

## 12. Suggested data model

This is a logical model, not a required SQL schema. Choose appropriate data types, indexes, foreign keys, constraints, and migration structure when implementing.

| Entity/table | Illustrative fields |
| --- | --- |
| exercises | id, user_id, name, subtitle, image reference, demo_url, tracking_type, muscle_groups, notes, rest_seconds_override, last_quick_added_at, archived_at |
| exercise_machines | id, user_id, exercise_id, name, rank, archived |
| routines | id, user_id, name, is_combo |
| routine_parts | id, user_id, combo_id, routine_id, rank |
| combo_supersets | id, user_id, part_id, entry_id, partner_ids, source_index, rest_index |
| routine_exercises | id, routine_id, exercise_id, position |
| workouts | id, user_id, started_at (original start), ended_at (latest close, nullable while active), duration_seconds (cumulative active time), originating_routine_id (nullable) |
| workout_intervals | id, workout_id, started_at, ended_at (nullable until this interval is closed) |
| workout_exercises | id (occurrence ID), workout_id, exercise_id, position |
| completed_sets | id, user_id, workout_exercise_id, machine_id, set_number, weight, weight_unit, tracking_type, reps, duration_seconds, completed_at |
| user_settings | user_id, default_rest_seconds, weight_unit, keep_screen_awake |

Implementation considerations:

- Enforce user ownership across references. Each routine or workout entry must reference its owner's exercise, and each completed set must reference an occurrence in its owner's workout.
- Give each occurrence a distinct position within its workout and each completed set a distinct set number within its occurrence. Allow multiple occurrences to reference the same exercise in a workout.
- Ensure each set has exactly the appropriate measurement for its tracking type.
- Support efficient queries for an exercise's latest performance and chronological history.
- Preserve historical measurements when exercises or routines are edited.
- Avoid cascading deletion of historical workouts or sets as a side effect of deleting a routine or archiving an exercise; an originating routine reference can be cleared if deleted.
- Persist workouts, ordered exercise occurrences, and completed sets in Supabase. Store draft values, display state, and the timer deadline locally.
- Give each timed interval a stable ID so retrying a queued start, resume, or close counts it once. The saved duration is the total time covered by closed intervals. The live elapsed time also includes any open interval.
- Do not introduce a required workout-finalization status or workout-level submission transaction.

## 13. Acceptance scenarios

The first release must pass the following scenarios. Section 7.3 defines the Android capabilities to test and document on the target device.

1. **Account isolation:** A user signs in with Google, creates an exercise and routine, and sees them after reopening the app. Another account cannot access either.
2. **Exercise reuse:** Bench press appears in two routines. Sets logged through the first are the defaults when performing it through the second.
3. **Historical set matching.** The previous performance was 100 lb × 10 and 80 lb × 6. The new rows suggest 80 lb × 10 and 80 lb × 6.
4. **One-tap completion.** Tap the first row's checkbox without typing. It records 80 lb × 10, marks the row complete, and starts the rest timer.
5. **Partial override:** Change the second row to 85 lb, leave its reps default at 6, and tap completion. The record is 85 lb × 6.
6. **Automatic completion:** Enter and commit a valid weight and reps for a new row. The set logs automatically once both values are entered, with no duplicate insert.
7. **Timed exercise.** Start the stopwatch for a 25 lb plank and stop it after 45 seconds. Verify the seconds field shows 45 and complete the set. Next time, the historical weight and duration are available for one-tap completion.
8. **No history:** Creating a new exercise results in blank input fields. An incomplete or invalid row cannot be accidentally recorded. Completing a set with a blank weight records zero.
9. **No workout submission:** Complete a set and immediately clear the workout. The workout screen is empty but the workout and set remain persisted, and the set remains in exercise history.
10. **Optional routine updates:** Change the exercise order in a workout. Finish without saving the routine and verify the next workout uses the original template. Repeat and choose to update the routine, then verify the next workout uses the new exercise order.
11. **Quick-add ordering:** Recently quick-added exercises move to the top of the full searchable library. Never-added exercises remain selectable.
12. **Set undo and editing:** Undo a completed row and verify its record is reversed. Complete it again and verify there is exactly one record. Correct a completed row and verify the existing record is updated.
13. **Timer controls.** Complete a set with an exercise-specific rest override. Adjust the remaining time, then complete a second set before expiry. Verify the second set starts its full rest period. Skip that rest and verify neither canceled deadline sounds an alert.
14. **Android PWA.** On a physical Android phone, verify the installed PWA gives a visible countdown and audible expiry alert in the foreground, including offline with notification permission denied and sound enabled. Lock the phone during a rest and reopen the app before and after the deadline. Verify the correct remaining time before expiry and automatic dismissal afterward. With notifications enabled, test persistence, countdown display, expiry sound, and tap-to-open in the foreground, background, and while locked. Document supported behavior and limitations as required by section 7.3.
15. **Reload recovery:** Reload during a workout and recover the same workout ID, occurrence IDs and order, input values, completed rows, and current timer deadline.
16. **Offline recording:** Go offline, start a workout, complete a set, reload, clear the workout, and reconnect. Verify the workout, its ordered occurrences, and the set linked to the correct occurrence reach Supabase exactly once.
17. **Routine management.** Create a routine, reorder its entries, then duplicate, edit, and delete the routine. Verify exercise history is preserved. Start an empty workout successfully.
18. **Unit conversion.** Switch between pounds and kilograms. Verify recorded weights and suggested weights represent the same physical loads in both units.
19. **History and corrections.** View an exercise's sets across routines and ad hoc workouts. Correct a set, delete another, then verify the history and the next workout's suggestions reflect both changes.
20. **Screen usability.** Verify the installed mobile web app is easy to use with one hand, including scrolling, numeric input, completion buttons, collapse controls, and timer access.
21. **Workout grouping.** Start a routine, record sets for two different exercises, then quick-add a third exercise and log a set. Verify all three occurrences belong to the same saved workout and each set belongs to its corresponding occurrence. Start another workout and verify its occurrences belong to a new workout ID.
22. **Workout duration.** Start a workout on Monday, background and reload the app, and clear the workout at 40 minutes. On Tuesday, open history and correct a set. Verify the duration still reads 40 minutes. Resume from Saved workouts, clear after five more minutes, and verify the same workout shows 45 minutes after sync and reload.
23. **Repeated exercise entries.** Start a workout with bench press and row, then quick-add bench press again. Record 100 lb × 10 as set 1 of the first bench press and 80 lb × 6 as set 1 of the second. Move the second bench press to the top, clear the workout, and resume it. Verify the order is bench press (80 lb × 6), bench press (100 lb × 10), row. Both bench press entries retain their own set 1, and row retains its place with no completed sets.
24. **Hidden and archived exercises.** Hide an occurrence with a recorded set and reload. It stays hidden. Clear and resume the workout to see it again with its original set. Archive the library exercise. Verify the routine editor flags it, starting the routine skips it, Quick Add omits it, and the saved workout still displays it.
25. **Partial and offline history.** Complete only sets 1 and 3 of an exercise offline. Start a later workout with the same exercise while still offline. All three rows suggest the weight from set 3. Rows 1 and 3 suggest their respective reps and row 2 leaves reps blank. After switching the exercise from repetitions to timed, verify suggestions come from earlier timed sets if available and are blank otherwise.
26. **Multiple devices.** Record a set on one device and sync. On a second device, open the saved workout and verify the recorded set is available while draft inputs and the first device's rest countdown stay local. Edit the weight on one device and reps on the other while offline. Reconnect and verify both edits survive. Repeat with different edits to weight and verify the user can resolve the conflict.
27. **Workout with zero sets.** Start a routine, clear it before logging any sets, and find it in Saved workouts. Resume it and verify the original workout ID, exercise occurrences, and order.

## 14. Scope and implementation decisions

The following are deliberate simplifying constraints:

- Workouts persist their ordered exercise occurrences and the sets recorded for each. No required workout submission, finished status, or dependency on a routine for logging sets.
- Saving the workout's list of exercises in order to a routine requires an explicit choice when finishing.
- No separate curated Quick Add library.
- No artificial limits on personal routines or exercises.
- No need for social features, coaching, shared routines, automated training plans, or complex workout analytics.

History-based set counts, completion on committed input, and replacement of an active rest countdown are required behaviors. The initial defaults are one blank set for an exercise with no matching history and 90 seconds of rest. Keep set recording fast and usable with one hand.

## 15. Implementation details

- Import Radix Primitives from the `radix-ui` npm package.
- Use biome, not eslint or prettier
- Use husky & lint-staged
- Use vitest
- Add .nvmrc for latest installed node availalbe via `fnm` binary
- Use `@supabase/supabase-js` with generated TypeScript database types for application queries through the Data API. Manage tables, constraints, and row-level security policies with version-controlled Supabase SQL migrations.
