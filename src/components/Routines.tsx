import { ArrowDown, ArrowUp, Play, Plus, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import {
  type ComboSuperset,
  hasComboSource,
  pruneComboSupersets,
} from "../data/combo-supersets";
import { equal } from "../data/merge";
import {
  duplicateRoutine,
  type Entry,
  entries,
  ids,
  move,
  type Routine,
  type RoutinePart,
  removeRoutine,
  routineBlocks,
  routineParts,
  saveRoutineParts,
} from "../data/model";
import {
  applySupersetEdit,
  exerciseBlocks,
  moveExerciseBlock,
  restMember,
} from "../data/supersets";
import { ComboExercises } from "./ComboExercises";
import { SupersetEditor } from "./SupersetEditor";
import { Empty, Menu, Modal, Picker, useUI } from "./shared";
import { useWorkoutActions } from "./workout-actions";

function OrderButtons({
  index,
  count,
  label,
  moveBy,
  remove,
}: {
  index: number;
  count: number;
  label: string;
  moveBy: (by: number) => void;
  remove?: () => void;
}) {
  return (
    <div className="entry-tools">
      <button
        type="button"
        className="icon"
        disabled={index === 0}
        aria-label={`Move ${label} up`}
        onClick={() => moveBy(-1)}
      >
        <ArrowUp />
      </button>
      <button
        type="button"
        className="icon"
        disabled={index === count - 1}
        aria-label={`Move ${label} down`}
        onClick={() => moveBy(1)}
      >
        <ArrowDown />
      </button>
      {remove && (
        <button
          type="button"
          className="icon"
          aria-label="Remove routine entry"
          onClick={remove}
        >
          <Trash2 />
        </button>
      )}
    </div>
  );
}

function ComboOrder({
  comboId,
  parts,
  setParts,
}: {
  comboId: string;
  parts: RoutinePart[];
  setParts: (parts: RoutinePart[]) => void;
}) {
  const { s } = useUI();
  const choices = Object.values(s.data.routines)
    .filter((r) => !r.is_combo)
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <>
      <div>
        <h3>Routine order</h3>
        <small>
          Add one or more routines. Changes to each routine appear in this combo
          automatically.
        </small>
      </div>
      {parts.map((part, i) => {
        const name =
          s.data.routines[part.routine_id]?.name ?? "Deleted routine";
        return (
          <fieldset
            className="editor-entry"
            key={part.id}
            aria-label={`Routine ${i + 1}: ${name}`}
          >
            <div className="entry-name">
              <b>{i + 1}</b>
              <strong>{name}</strong>
            </div>
            <OrderButtons
              index={i}
              count={parts.length}
              label={name}
              moveBy={(by) => {
                const next = structuredClone(parts);
                move(next, part.id, by);
                setParts(next);
              }}
              remove={() => setParts(parts.filter((p) => p.id !== part.id))}
            />
          </fieldset>
        );
      })}
      {choices.length ? (
        <div className="combo-choices">
          {choices.map((r) => (
            <button
              type="button"
              className="pick"
              key={r.id}
              aria-label={`Add ${r.name}`}
              onClick={() =>
                setParts([
                  ...parts,
                  {
                    id: ids(),
                    combo_id: comboId,
                    routine_id: r.id,
                    rank: parts.length + 1,
                  },
                ])
              }
            >
              <span>
                <strong>{r.name}</strong>
                <small>
                  {routineBlocks(s.data, r.id).flat().length} exercises
                </small>
              </span>
              <Plus className="plus" size={20} />
            </button>
          ))}
        </div>
      ) : (
        <Empty>Create a regular routine first to use it in a combo.</Empty>
      )}
    </>
  );
}

export function RoutineEditor({
  routine,
  onClose,
}: {
  routine?: Routine;
  onClose: (savedId?: string) => void;
}) {
  const { s, run } = useUI(),
    [id] = useState(() => routine?.id ?? ids()),
    [combo, setCombo] = useState(routine?.is_combo ?? false),
    [initialParts] = useState(() => routineParts(s.data, id)),
    [parts, setParts] = useState(initialParts),
    [name, setName] = useState(routine?.name ?? "");
  const [originalSupersets] = useState(s.data.combo_supersets);
  const [edits, setEdits] = useState<Record<string, ComboSuperset | null>>({});
  const customizations = { ...originalSupersets, ...edits };
  const [initial] = useState(() => structuredClone(entries(s.data, id))),
    [rows, setRows] = useState(initial),
    [pick, setPick] = useState(false),
    [group, setGroup] = useState<Entry[] | null>(null),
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
          f.data.routines[id] = { id, name: name.trim(), is_combo: combo };
        if (combo) {
          saveRoutineParts(f.data, id, initialParts, parts);
          for (const [key, edit] of Object.entries(edits)) {
            const source = edit ?? originalSupersets[key];
            if (!source || !hasComboSource(f.data, source)) continue;
            const current = f.data.combo_supersets[key];
            if (
              !equal(originalSupersets[key], current) &&
              !equal(edit, current ?? null)
            )
              throw Error(
                "This superset changed. Reopen the combo to edit it.",
              );
            if (edit) f.data.combo_supersets[key] = edit;
            else delete f.data.combo_supersets[key];
          }
          return;
        }
        for (const old of initial)
          if (!rows.some((r) => r.id === old.id))
            delete f.data.routine_entries[old.id];
        pruneComboSupersets(f.data);
        for (const row of rows) {
          const old = initial.find((r) => r.id === row.id);
          if (!old) f.data.routine_entries[row.id] = { ...row };
          else {
            const current = f.data.routine_entries[row.id];
            if (!current) continue;
            if (old.rank !== row.rank) current.rank = row.rank;
            if (old.superset_id !== row.superset_id)
              current.superset_id = row.superset_id;
            if (old.superset_rest !== row.superset_rest)
              current.superset_rest = row.superset_rest;
          }
        }
      })
    )
      onClose(id);
  }
  const blocks = exerciseBlocks(rows);
  function shift(entry: Entry, target: Entry) {
    const next = structuredClone(rows);
    moveExerciseBlock(next, entry.id, target.id);
    setRows(next);
  }
  function newEntry(entryId: string, exerciseId: string): Entry {
    return {
      id: entryId,
      exercise_id: exerciseId,
      routine_id: id,
      rank: (rows.at(-1)?.rank ?? 0) + 1,
      default_sets: null,
      superset_id: null,
      superset_rest: null,
    };
  }
  return (
    <Modal title={routine ? "Edit routine" : "New routine"} onClose={onClose}>
      <form onSubmit={save}>
        {!routine && (
          <fieldset className="tracking-field">
            <legend>Routine type</legend>
            <div className="seg">
              <button
                type="button"
                aria-pressed={!combo}
                onClick={() => setCombo(false)}
              >
                Exercises
              </button>
              <button
                type="button"
                aria-pressed={combo}
                onClick={() => setCombo(true)}
              >
                Combo routine
              </button>
            </div>
          </fieldset>
        )}
        <label>
          Routine name
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            placeholder={combo ? "e.g. Full body" : "e.g. Upper body"}
          />
        </label>
        {combo ? (
          <>
            <ComboOrder comboId={id} parts={parts} setParts={setParts} />
            {!!parts.length && (
              <div>
                <h3>Customize exercises</h3>
                <small>
                  Add superset partners just for this combo. Reset removes the
                  added partners.
                </small>
              </div>
            )}
            {parts.map((part, i) => (
              <ComboExercises
                key={part.id}
                part={part}
                position={i + 1}
                customizations={customizations}
                onChange={(key, custom) =>
                  setEdits({ ...edits, [key]: custom })
                }
              />
            ))}
          </>
        ) : (
          <>
            <h3>Exercise order</h3>
            {blocks.map((block, i) => {
              const r = block[0],
                grouped = block.length > 1;
              const trigger = grouped && restMember(block);
              return (
                <fieldset
                  className="editor-entry"
                  key={r.id}
                  aria-label={
                    grouped
                      ? "Superset"
                      : `Exercise ${i + 1}: ${s.data.exercises[r.exercise_id]?.name}`
                  }
                >
                  <div className="entry-name">
                    <b>{i + 1}</b>
                    <span>
                      {grouped && <strong>Superset</strong>}
                      {block.map((entry) => (
                        <span className="entry-exercise" key={entry.id}>
                          {s.data.exercises[entry.exercise_id]?.name}
                          {s.data.exercises[entry.exercise_id]?.archived && (
                            <small>Archived</small>
                          )}
                        </span>
                      ))}
                    </span>
                  </div>
                  <OrderButtons
                    index={i}
                    count={blocks.length}
                    label="exercise"
                    moveBy={(by) => shift(r, blocks[i + by][0])}
                    remove={
                      grouped
                        ? undefined
                        : () => setRows(rows.filter((x) => x.id !== r.id))
                    }
                  />
                  <div className="entry-options">
                    {grouped && (
                      <small>
                        {trigger
                          ? `Rest after ${s.data.exercises[trigger.exercise_id].name}`
                          : "Rest off"}
                      </small>
                    )}
                    <button
                      type="button"
                      className="text-link"
                      onClick={() => setGroup(block)}
                    >
                      {grouped ? "Edit superset" : "Create superset"}
                    </button>
                  </div>
                </fieldset>
              );
            })}
            <button
              type="button"
              className="btn dashed"
              onClick={() => setPick(true)}
            >
              <Plus />
              Add exercise
            </button>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <button
          type="submit"
          className="btn primary"
          disabled={combo && !parts.length}
        >
          {combo ? "Save combo routine" : "Save routine"}
        </button>
      </form>
      {group && (
        <SupersetEditor
          initial={group}
          rows={rows}
          source="routine"
          onClose={() => setGroup(null)}
          onSave={(edit) => {
            const next = structuredClone(rows);
            applySupersetEdit(next, group, edit, (member) =>
              newEntry(member.id, member.exercise_id),
            );
            setRows(next);
            return true;
          }}
        />
      )}
      {pick && (
        <Picker
          title="Add to routine"
          onClose={() => setPick(false)}
          onPick={(e) => {
            setRows([...rows, newEntry(ids(), e.id)]);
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
    [edit, setEdit] = useState<Routine | null>(null);
  async function remove(r: Routine) {
    const combos = new Set(
      Object.values(s.data.routine_parts)
        .filter((p) => p.routine_id === r.id)
        .map((p) => p.combo_id),
    );
    const linked = [...combos]
      .map((id) => `“${s.data.routines[id].name}”`)
      .join(", ");
    const impact = linked ? ` This will also remove it from ${linked}.` : "";
    if (
      await ask(
        "Delete routine?",
        `Remove “${r.name}” from your routines?${impact} Your exercises and saved workouts will stay in your journal.`,
        "Delete routine",
      )
    )
      await run((f) => removeRoutine(f.data, r.id));
  }
  const list = Object.values(s.data.routines).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  return (
    <>
      <div className="routine-grid">
        {list.map((r) => {
          const blocks = routineBlocks(s.data, r.id);
          const links = r.is_combo && routineParts(s.data, r.id);
          return (
            <article className="routine-card" key={r.id}>
              <div className="split">
                <h2>{r.name}</h2>
                <Menu
                  label={`Manage ${r.name}`}
                  items={[
                    { text: "Edit routine", action: () => setEdit(r) },
                    {
                      text: "Duplicate routine",
                      action: () =>
                        void run((f) => duplicateRoutine(f.data, r.id)),
                    },
                    { text: "Delete routine", action: () => void remove(r) },
                  ]}
                />
              </div>
              <small>
                {r.is_combo && "Combo · "}
                {blocks.flat().length} exercises
              </small>
              {links && (
                <div className="combo-sources">
                  {links
                    .map((part) => s.data.routines[part.routine_id].name)
                    .join(" → ") || "No linked routines"}
                </div>
              )}
              <div className="routine-names">
                {blocks
                  .map((block) =>
                    block
                      .map((e) => s.data.exercises[e.exercise_id]?.name)
                      .join(" + "),
                  )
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
      {edit && <RoutineEditor routine={edit} onClose={() => setEdit(null)} />}
    </>
  );
}
