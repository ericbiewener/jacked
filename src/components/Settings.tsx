import { Bell, LogOut, RefreshCw } from "lucide-react";
import { Switch } from "radix-ui";
import { useState } from "react";
import { type Conflict, diff, resolve } from "../data/merge";
import { changeUnit, prefs, type Unit, whole } from "../data/model";
import { dateLabel, useUI } from "./shared";
export function Settings({
  permission,
  requestPermission,
}: {
  permission: string;
  requestPermission: () => void;
}) {
  const { s, store, run, demo, signOut } = useUI(),
    p = prefs(s),
    [editedRest, setRest] = useState<string | null>(null),
    [message, setMessage] = useState("");
  const rest = editedRest ?? String(p.rest_seconds);
  const pending = diff(s.base, s.data).count;
  function conflictLabel(c: Conflict) {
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
            c.field === "weight_kg"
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
    if ("set_number" in value)
      return `Set ${value.set_number} · ${value.weight_kg} kg × ${value.amount} ${value.tracking === "reps" ? "reps" : "seconds"}`;
    return Object.entries(value)
      .filter(([k]) => k !== "id" && !k.endsWith("_id"))
      .map(([k, v]) => `${k.replaceAll("_", " ")}: ${v}`)
      .join(", ");
  }
  return (
    <div className="settings">
      <section className="panel">
        <h2>Training preferences</h2>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!whole(rest, 0)) {
              setMessage("Enter a whole number of seconds, zero or greater.");
              return;
            }
            if (
              await run((f) => {
                f.data.settings[f.owner] = {
                  ...prefs(f),
                  rest_seconds: Number(rest),
                };
              })
            ) {
              setRest(null);
              setMessage("Rest duration saved.");
            }
          }}
        >
          <label>
            Default rest (seconds)
            <span className="field-action">
              <input
                inputMode="numeric"
                value={rest}
                onChange={(e) => {
                  setRest(e.target.value);
                  setMessage("");
                }}
              />
              <button type="submit" className="btn">
                Save
              </button>
            </span>
          </label>
          {message && <small role="status">{message}</small>}
        </form>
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
      <section className="panel">
        <h2>Workout notifications</h2>
        <p>
          Return to your active workout from the notification and see when your
          rest ends.
        </p>
        <div className="setting-row">
          <small>
            Permission ·{" "}
            {permission === "default" ? "Not requested" : permission}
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
            To enable notifications, change this site's permissions in your
            browser.
          </small>
        )}
      </section>
      <section className="panel">
        <h2>{demo ? "Local demo" : "Account & sync"}</h2>
        <p>
          {demo
            ? "This sample journal is stored in this browser tab."
            : store.message ||
              (!navigator.onLine
                ? "Offline. Changes will sync when connected."
                : pending
                  ? `${pending} changes waiting to sync.`
                  : "Your journal is synced.")}
        </p>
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
        <button type="button" className="btn spaced" onClick={signOut}>
          <LogOut />
          {demo ? "Leave demo" : "Sign out"}
        </button>
      </section>
    </div>
  );
}
