import { Bell, CloudCheck, LogOut, RefreshCw } from "lucide-react";
import { Switch } from "radix-ui";
import { useMemo, useState } from "react";
import type { ComboSuperset } from "../data/combo-supersets";
import { machineName } from "../data/machines";
import { type Conflict, diff, resolve } from "../data/merge";
import {
  changeUnit,
  prefs,
  refreshMachines,
  type Unit,
  whole,
} from "../data/model";
import { ptScheduleLabel } from "../data/pt";
import { scheduleDayLabel } from "../data/schedule";
import { androidApp, workoutNotification } from "../native";
import { dateLabel, useUI } from "./shared";

function PTReminder({
  permission,
  exactAlarms,
  requestPermission,
}: {
  permission: string;
  exactAlarms?: boolean;
  requestPermission: () => Promise<boolean>;
}) {
  const { s, run } = useUI();
  const reminder = s.local.ptReminder ?? { enabled: false, time: "18:00" };
  const supported = androidApp || "serviceWorker" in navigator;
  const canEnable =
    supported && (permission === "granted" || permission === "default");

  function save(change: { enabled?: boolean; time?: string }) {
    return run((f) => {
      f.local.ptReminder = { ...(f.local.ptReminder ?? reminder), ...change };
    }, false);
  }

  return (
    <section className="panel">
      <div className="split pt-reminder-heading">
        <h2>PT reminder</h2>
        <Switch.Root
          aria-label="PT reminder"
          className="switch"
          checked={reminder.enabled}
          disabled={!reminder.enabled && !canEnable}
          onCheckedChange={async (enabled) => {
            if (
              enabled &&
              permission !== "granted" &&
              !(await requestPermission())
            )
              return;
            await save({ enabled });
          }}
        >
          <Switch.Thumb />
        </Switch.Root>
      </div>
      <p>
        Get a daily notification on this device only if you have PT left. Tap
        the list of unfinished exercises to open PT.
      </p>
      <label className="setting-row">
        <strong>Reminder time</strong>
        <input
          type="time"
          required
          value={reminder.time}
          onChange={(e) => {
            if (e.target.value) void save({ time: e.target.value });
          }}
        />
      </label>
      {!supported ||
      permission === "unsupported" ||
      permission === "unavailable" ? (
        <small>PT reminders are unavailable here.</small>
      ) : permission === "denied" ? (
        <small>
          {androidApp
            ? "Allow PT reminders in Android Settings → Apps → Jacked → Notifications."
            : "Allow notifications in your browser’s site settings."}
        </small>
      ) : !androidApp ? (
        <small>Browser reminders only work while Jacked is running.</small>
      ) : reminder.enabled && exactAlarms === false ? (
        <small>
          Android may delay reminders. For on-time alerts, allow alarms &amp;
          reminders under Rest timer sound.
        </small>
      ) : null}
    </section>
  );
}

export function Settings({
  permission,
  ptPermission,
  exactAlarms,
  requestPermission,
}: {
  permission: string;
  ptPermission: string;
  exactAlarms?: boolean;
  requestPermission: () => Promise<boolean>;
}) {
  const { s, store, run, demo, signOut, error } = useUI(),
    p = prefs(s),
    [restField, setRestField] = useState<{
      draft: string | null;
      message: string;
    }>({
      draft: null,
      message: "",
    });
  const pending = useMemo(
    () => (demo ? 0 : diff(s.base, s.data).count),
    [demo, s.base, s.data],
  );
  function syncStatus() {
    if (demo)
      return androidApp
        ? "This sample journal is stored on this device."
        : "This sample journal is stored in this browser tab.";
    if (store.message) return store.message;
    if (s.conflicts.length) return "Review sync conflicts.";
    if (!navigator.onLine) return "Offline. Changes will sync when connected.";
    if (store.busy || !store.refreshed) return "Syncing…";
    if (pending) return `${pending} changes waiting to sync.`;
    return (
      <>
        <CloudCheck size={16} color="var(--teal)" aria-hidden="true" />
        Synced
      </>
    );
  }
  async function saveRest() {
    const { draft } = restField;
    if (draft === null) return;
    if (!whole(draft, 0)) {
      setRestField({
        draft,
        message: "Enter a whole number of seconds, zero or greater.",
      });
      return;
    }
    if (
      await run((f) => {
        f.data.settings[f.owner] = { ...prefs(f), rest_seconds: Number(draft) };
      })
    ) {
      setRestField((current) =>
        current === restField
          ? { draft: null, message: "Rest duration saved." }
          : current,
      );
    }
  }
  function conflictLabel(c: Conflict) {
    if (c.table === "exercise_machines") {
      const m =
        s.data.exercise_machines[c.id] ?? s.base.exercise_machines[c.id];
      return `${s.data.exercises[m.exercise_id].name} · Machine ${m.name}`;
    }
    if (c.table === "combo_supersets") {
      const custom = (c.mine ?? c.theirs) as ComboSuperset;
      const part = s.data.routine_parts[custom.part_id];
      const source = s.data.routine_entries[custom.entry_id];
      if (part && source)
        return `${s.data.routines[part.combo_id].name} · Superset for ${s.data.exercises[source.exercise_id].name}`;
    }
    if (c.table === "routine_parts") {
      const part = s.data.routine_parts[c.id] ?? s.base.routine_parts[c.id];
      if (part) {
        const combo = s.data.routines[part.combo_id];
        const source = s.data.routines[part.routine_id];
        if (combo && source)
          return `${combo.name} · Position of ${source.name}`;
      }
    }
    if (c.table === "routines") {
      const routine = s.data.routines[c.id] ?? s.base.routines[c.id];
      if (routine)
        return `${routine.is_combo ? "Combo routine" : "Routine"} · ${routine.name}`;
    }
    if (c.table === "exercises" && c.field === "pt_weekdays")
      return `${s.data.exercises[c.id].name} · PT schedule`;
    if (c.table === "schedule_days") {
      const plan = c.mine ?? c.theirs;
      if (plan && typeof plan === "object" && typeof plan.day === "number")
        return `Schedule · ${scheduleDayLabel(plan.day)}`;
    }
    if (c.table === "workouts" && !c.field) {
      const workout = s.data.workouts[c.id];
      if (workout) return `${workout.name} · ${dateLabel(workout.started_at)}`;
    }
    if (c.table === "completed_sets") {
      const rec =
        s.data.completed_sets[c.id] ??
        s.base.completed_sets[c.id] ??
        (typeof c.mine === "object" ? c.mine : c.theirs);
      if (rec && typeof rec === "object" && "occurrence_id" in rec) {
        const occ =
          s.data.occurrences[String(rec.occurrence_id)] ??
          s.base.occurrences[String(rec.occurrence_id)];
        if (occ) {
          const workout = s.data.workouts[occ.workout_id];
          return [
            s.data.exercises[occ.exercise_id]?.name,
            workout && dateLabel(workout.started_at),
            `Set ${rec.set_number}`,
            c.field === "machine_id"
              ? "Machine"
              : c.field === "weight_kg"
                ? "Weight"
                : c.field === "amount"
                  ? rec.tracking === "timed"
                    ? "Seconds"
                    : "Reps"
                  : "Recorded set",
          ]
            .filter(Boolean)
            .join(" · ");
        }
      }
    }
    return [
      c.table.replaceAll("_", " "),
      c.field?.replaceAll("_", " ") || "record",
      c.id.slice(0, 8),
    ].join(" · ");
  }
  function describeVersion(c: Conflict, side: "mine" | "theirs") {
    const value = c[side];
    if (c.table === "completed_sets" && c.field === "machine_id")
      return machineName(s.data, typeof value === "string" ? value : null);
    if (c.table === "combo_supersets") {
      if (!value) return "Reset superset";
      const custom = value as ComboSuperset;
      const source = s.data.routine_entries[custom.entry_id];
      const members = [...custom.partner_ids];
      members.splice(custom.source_index, 0, source.exercise_id);
      const names = members.map((id) => s.data.exercises[id].name);
      const rest =
        custom.rest_index === null
          ? "Rest off"
          : `Rest after ${names[custom.rest_index]}`;
      return `${names.join(" + ")} · ${rest}`;
    }
    if (c.table === "routine_parts")
      return value === null
        ? "Remove from combo"
        : `Position ${typeof value === "object" ? value.rank : value}`;
    if (c.table === "routines" && value && typeof value === "object")
      return `Keep “${value.name}”`;
    if (c.table === "exercises" && c.field === "pt_weekdays")
      return typeof value === "number" ? ptScheduleLabel(value) : "PT off";
    if (c.table === "schedule_days")
      return (
        (value &&
          typeof value === "object" &&
          s.data.routines[String(value.routine_id)]?.name) ||
        "Rest day"
      );
    if (
      c.table === "workouts" &&
      !c.field &&
      (c.mine === null || c.theirs === null)
    )
      return value === null
        ? "Delete workout and its sets"
        : "Keep edited workout";
    if (value === null) return c.field ? "Unset" : "Deleted";
    if (typeof value !== "object")
      return String(value) + (c.field === "weight_kg" ? " kg" : "");
    if ("set_number" in value) {
      const machine =
        typeof value.machine_id === "string"
          ? ` · ${machineName(s.data, value.machine_id)}`
          : "";
      return `Set ${value.set_number}${machine} · ${value.weight_kg} kg × ${value.amount} ${value.tracking === "reps" ? "reps" : "seconds"}`;
    }
    return Object.entries(value)
      .filter(([k]) => k !== "id" && !k.endsWith("_id"))
      .map(([k, v]) => `${k.replaceAll("_", " ")}: ${v}`)
      .join(", ");
  }
  return (
    <div className="settings">
      <section className="panel">
        <h2>{demo ? "Local demo" : "Account & sync"}</h2>
        <p className="inline" role="status">
          {syncStatus()}
        </p>
        {s.conflicts.map((c) => (
          <div className="conflict" key={c.table + c.id + c.field}>
            <h3>Choose which change to keep</h3>
            <small>{conflictLabel(c)}</small>
            {(["mine", "theirs"] as const).map((side) => (
              <button
                type="button"
                className="btn"
                key={side}
                onClick={() =>
                  run((f) => {
                    const idx = f.conflicts.findIndex(
                      (k) =>
                        k.id === c.id &&
                        k.table === c.table &&
                        k.field === c.field,
                    );
                    if (idx >= 0) {
                      resolve(f.data, f.conflicts[idx], side);
                      if (c.table === "exercise_machines") refreshMachines(f);
                      f.conflicts.splice(idx, 1);
                    }
                  })
                }
              >
                {side === "mine" ? "This device" : "Server"} ·{" "}
                {describeVersion(c, side)}
              </button>
            ))}
          </div>
        ))}
        <div className="actions">
          {!demo && (
            <button
              type="button"
              className="btn"
              onClick={() => store.schedule()}
            >
              <RefreshCw />
              Retry sync
            </button>
          )}
          <button type="button" className="btn" onClick={signOut}>
            <LogOut />
            {demo ? "Leave demo" : "Sign out"}
          </button>
        </div>
      </section>
      <section className="panel">
        <h2>Training preferences</h2>
        <label className="default-rest">
          Default rest (seconds)
          <input
            inputMode="numeric"
            value={restField.draft ?? String(p.rest_seconds)}
            onChange={(e) =>
              setRestField({ draft: e.target.value, message: "" })
            }
            onBlur={saveRest}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
            aria-describedby={restField.message ? "rest-status" : undefined}
          />
        </label>
        {restField.message && (
          <small id="rest-status" role="status">
            {restField.message}
          </small>
        )}
        <div className="setting-row">
          <strong>Weight unit</strong>
          <div className="seg">
            {(["lb", "kg"] as Unit[]).map((u) => (
              <button
                type="button"
                aria-pressed={u === p.unit}
                key={u}
                onClick={() => run((f) => changeUnit(f, u))}
              >
                {u}
              </button>
            ))}
          </div>
        </div>
        <div className="setting-row">
          <div>
            <strong>Keep screen awake</strong>
            <small>
              {"wakeLock" in navigator
                ? "During an active workout"
                : "Unavailable on this device"}
            </small>
          </div>
          <Switch.Root
            aria-label="Keep screen awake"
            className="switch"
            checked={p.keep_awake}
            onCheckedChange={(v) =>
              run((f) => {
                f.data.settings[f.owner] = { ...prefs(f), keep_awake: v };
              })
            }
          >
            <Switch.Thumb />
          </Switch.Root>
        </div>
      </section>
      <PTReminder
        permission={ptPermission}
        exactAlarms={exactAlarms}
        requestPermission={requestPermission}
      />
      {androidApp && (
        <section className="panel">
          <h2>Rest timer sound</h2>
          <p>
            {exactAlarms
              ? "Rest timers can sound on time while your phone is locked. Use your phone’s alarm volume to adjust the chime."
              : "Allow alarms & reminders so your rest chime can sound on time while your phone is locked."}
          </p>
          {exactAlarms === false && (
            <button
              type="button"
              className="btn"
              onClick={() =>
                void workoutNotification
                  .openAlarmSettings()
                  .catch((e: Error) => error(e.message))
              }
            >
              Allow alarms &amp; reminders
            </button>
          )}
          {exactAlarms === undefined && (
            <small>
              Alarm access ·{" "}
              {permission === "checking" ? "Checking…" : "Unavailable"}
            </small>
          )}
        </section>
      )}
      <section className="panel">
        <h2>Workout notifications</h2>
        <p>
          {androidApp
            ? "See your live rest countdown in the notification and tap it to return to your workout."
            : "Return to your active workout from the notification and see when your rest ends."}
        </p>
        <div className="setting-row">
          <small>
            Permission ·{" "}
            {permission === "default" ? "Ready to enable" : permission}
          </small>
          {permission === "default" && (
            <button type="button" className="btn" onClick={requestPermission}>
              <Bell />
              Enable
            </button>
          )}
        </div>
        {permission === "denied" && (
          <small>
            {androidApp
              ? "To enable workout notifications, open Android Settings → Apps → Jacked → Notifications."
              : "To enable notifications, change this site's permissions in your browser."}
          </small>
        )}
      </section>
    </div>
  );
}
