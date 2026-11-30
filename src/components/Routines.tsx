import { ArrowDown, ArrowUp, Layers, Play, Plus, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { type Entry, entries, ids, move, type Routine } from "../data/model";
import { Empty, IgnoreRestTimer, Menu, Modal, Picker, useUI } from "./shared";
import { useWorkoutActions } from "./workout-actions";

function RoutineEditor({
  routine,
  onClose,
}: {
  routine?: Routine;
  onClose: () => void;
}) {
  const { s, run } = useUI(),
    [id] = useState(() => routine?.id ?? ids()),
    [name, setName] = useState(routine?.name ?? "");
  const [initial] = useState(() => structuredClone(entries(s.data, id))),
    [rows, setRows] = useState(initial),
    [pick, setPick] = useState(false),
    [error, setError] = useState("");
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError("Enter a routine name.");
      return;
    }
    if (
      await run((f) => {
        if (routine && !f.data.routines[id])
          throw Error("This routine was deleted.");
        if (!routine || name.trim() !== routine.name)
          f.data.routines[id] = { id, name: name.trim() };
        for (const old of initial)
          if (!rows.some((r) => r.id === old.id))
            delete f.data.routine_entries[old.id];
        for (const row of rows) {
          const old = initial.find((r) => r.id === row.id);
          if (!old) f.data.routine_entries[row.id] = { ...row };
          else {
            const current = f.data.routine_entries[row.id];
            if (!current) continue;
            if (old.rank !== row.rank) current.rank = row.rank;
            if (old.ignore_rest_timer !== row.ignore_rest_timer)
              current.ignore_rest_timer = row.ignore_rest_timer;
          }
        }
      })
    )
      onClose();
  }
  function shift(entry: Entry, by: number) {
    const next = structuredClone(rows);
    move(next, entry.id, by);
    setRows(next);
  }
  return (
    <Modal title={routine ? "Edit routine" : "New routine"} onClose={onClose}>
      <form onSubmit={save}>
        <label>
          Routine name
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            placeholder="e.g. Upper body"
          />
        </label>
        <h3>Exercise order</h3>
        {rows.map((r, i) => (
          <fieldset
            className="editor-entry"
            key={r.id}
            aria-label={`Exercise ${i + 1}: ${s.data.exercises[r.exercise_id]?.name}`}
          >
            <div className="entry-name">
              <b>{i + 1}</b>
              <span>
                <strong>{s.data.exercises[r.exercise_id]?.name}</strong>
                {s.data.exercises[r.exercise_id]?.archived && (
                  <small>Archived</small>
                )}
              </span>
            </div>
            <div className="entry-tools">
              <button
                type="button"
                className="icon"
                disabled={!i}
                aria-label="Move exercise up"
                onClick={() => shift(r, -1)}
              >
                <ArrowUp />
              </button>
              <button
                type="button"
                className="icon"
                disabled={i === rows.length - 1}
                aria-label="Move exercise down"
                onClick={() => shift(r, 1)}
              >
                <ArrowDown />
              </button>
              <button
                type="button"
                className="icon"
                aria-label="Remove routine entry"
                onClick={() => setRows(rows.filter((x) => x.id !== r.id))}
              >
                <Trash2 />
              </button>
            </div>
            <IgnoreRestTimer
              checked={r.ignore_rest_timer ?? false}
              onChange={(checked) =>
                setRows((rows) =>
                  rows.map((row) =>
                    row.id === r.id
                      ? { ...row, ignore_rest_timer: checked }
                      : row,
                  ),
                )
              }
            />
          </fieldset>
        ))}
        <button
          type="button"
          className="btn dashed"
          onClick={() => setPick(true)}
        >
          <Plus />
          Add exercise
        </button>
        {error && <p role="alert">{error}</p>}
        <button type="submit" className="btn primary">
          Save routine
        </button>
      </form>
      {pick && (
        <Picker
          title="Add to routine"
          onClose={() => setPick(false)}
          onPick={(e, ignoreRestTimer) => {
            setRows([
              ...rows,
              {
                id: ids(),
                routine_id: id,
                exercise_id: e.id,
                ignore_rest_timer: ignoreRestTimer,
                rank: (rows.at(-1)?.rank ?? 0) + 1,
                default_sets: null,
              },
            ]);
            setPick(false);
          }}
        />
      )}
    </Modal>
  );
}
export function Routines() {
  const { s, run, ask } = useUI(),
    actions = useWorkoutActions(),
    [edit, setEdit] = useState<Routine | true | null>(null);
  async function duplicate(r: Routine) {
    await run((f) => {
      const id = ids();
      f.data.routines[id] = { id, name: `${r.name} (copy)` };
      for (const entry of entries(f.data, r.id)) {
        const key = ids();
        f.data.routine_entries[key] = {
          ...entry,
          id: key,
          routine_id: id,
          default_sets: null,
        };
      }
    });
  }
  async function remove(r: Routine) {
    if (
      await ask(
        "Delete routine?",
        `Remove “${r.name}” from your routines? Your exercises and saved workouts will stay in your journal.`,
        "Delete routine",
      )
    )
      await run((f) => {
        for (const entry of entries(f.data, r.id))
          delete f.data.routine_entries[entry.id];
        for (const w of Object.values(f.data.workouts))
          if (w.routine_id === r.id) w.routine_id = null;
        delete f.data.routines[r.id];
      });
  }
  const list = Object.values(s.data.routines).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  return (
    <>
      <div className="section-head">
        <h2>Your routines</h2>
        <button
          type="button"
          className="btn primary"
          onClick={() => setEdit(true)}
        >
          <Plus />
          New routine
        </button>
      </div>
      <div className="routine-grid">
        {list.map((r) => {
          const es = entries(s.data, r.id);
          return (
            <article className="routine-card" key={r.id}>
              <div className="split">
                <Layers className="accent" />
                <Menu
                  label={`Manage ${r.name}`}
                  items={[
                    { text: "Edit routine", action: () => setEdit(r) },
                    {
                      text: "Duplicate routine",
                      action: () => void duplicate(r),
                    },
                    { text: "Delete routine", action: () => void remove(r) },
                  ]}
                />
              </div>
              <h3>{r.name}</h3>
              <small>{es.length} exercises</small>
              <div className="routine-names">
                {es
                  .map((e) => s.data.exercises[e.exercise_id]?.name)
                  .join(" · ") || "No exercises yet"}
              </div>
              <button
                type="button"
                className="btn"
                onClick={() => actions.start(r.id)}
              >
                <Play />
                Start routine
              </button>
            </article>
          );
        })}
      </div>
      {!list.length && (
        <Empty>Create a routine to reuse your exercise order.</Empty>
      )}
      <button
        type="button"
        className="btn spaced"
        onClick={() => actions.start(null)}
      >
        <Plus />
        Start empty workout
      </button>
      {edit && (
        <RoutineEditor
          routine={edit === true ? undefined : edit}
          onClose={() => setEdit(null)}
        />
      )}
    </>
  );
}
