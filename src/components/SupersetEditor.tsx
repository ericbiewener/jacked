import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { useState } from "react";
import { ids } from "../data/model";
import { matchesExercise } from "../data/muscle-groups";
import {
  exerciseBlocks,
  restMember,
  type SupersetEdit,
  type SupersetEntry,
  type SupersetMember,
} from "../data/supersets";
import { Modal, MuscleFilter, MuscleTags, SearchBox, useUI } from "./shared";

export function SupersetEditor<T extends SupersetEntry>({
  initial,
  rows,
  source,
  onSave,
  onClose,
}: {
  initial: T[];
  rows: T[];
  source: "workout" | "routine";
  onSave: (edit: SupersetEdit) => Promise<boolean> | boolean;
  onClose: () => void;
}) {
  const { s, error } = useUI();
  const editing = initial.length > 1;
  const [members, setMembers] = useState<SupersetMember[]>(initial);
  const [rest, setRest] = useState<string | null>(
    editing && !restMember(initial)
      ? null
      : (initial.find((m) => m.superset_rest)?.id ?? "first"),
  );
  const [choosing, setChoosing] = useState(!editing);
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState(0);
  const [busy, setBusy] = useState(false);
  const name = (member: SupersetMember) =>
    s.data.exercises[member.exercise_id].name;
  const exercises = Object.values(s.data.exercises).filter((e) => !e.archived);
  const available = exerciseBlocks(rows)
    .filter(
      (block) =>
        block.length === 1 || block[0].superset_id === initial[0].superset_id,
    )
    .flat()
    .filter(
      (row) =>
        !members.some((m) => m.id === row.id) &&
        matchesExercise(s.data.exercises[row.exercise_id], query, group),
    );
  const library = exercises
    .filter((exercise) => matchesExercise(exercise, query, group))
    .sort((a, b) => a.name.localeCompare(b.name));
  function pick(member: SupersetMember) {
    setMembers([...members, member]);
    setChoosing(false);
    setQuery("");
    setGroup(0);
  }
  function remove(id: string) {
    const next = members.filter((m) => m.id !== id);
    setMembers(next);
    if (rest === id) setRest("first");
  }
  function shift(i: number, by: number) {
    const next = [...members];
    next.splice(i + by, 0, next.splice(i, 1)[0]);
    setMembers(next);
  }
  async function save(edit: SupersetEdit) {
    if (busy) return;
    setBusy(true);
    try {
      if (await onSave(edit)) onClose();
    } catch (e) {
      error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={editing ? "Edit superset" : "Create superset"}
      onClose={onClose}
    >
      <div className="superset-editor">
        <ol className="superset-order">
          {members.map((m, i) => (
            <li key={m.id}>
              <span>
                {i + 1}. {name(m)}
              </span>
              <button
                type="button"
                className="icon"
                aria-label={`Move ${name(m)} up`}
                disabled={i === 0}
                onClick={() => shift(i, -1)}
              >
                <ArrowUp />
              </button>
              <button
                type="button"
                className="icon"
                aria-label={`Move ${name(m)} down`}
                disabled={i === members.length - 1}
                onClick={() => shift(i, 1)}
              >
                <ArrowDown />
              </button>
              <button
                type="button"
                className="icon"
                aria-label={`Remove ${name(m)} from superset`}
                disabled={members.length === 1}
                onClick={() => remove(m.id)}
              >
                <X />
              </button>
            </li>
          ))}
        </ol>
        {choosing ? (
          <div>
            <SearchBox
              value={query}
              onChange={setQuery}
              placeholder="Find an exercise"
            />
            <MuscleFilter
              exercises={exercises}
              value={group}
              onChange={setGroup}
            />
            <div className="superset-choices">
              {!!available.length && <h3>In this {source}</h3>}
              {available.map((row) => (
                <button
                  type="button"
                  className="pick"
                  key={row.id}
                  onClick={() => pick(row)}
                >
                  {rows.indexOf(row) + 1}. {name(row)} <Plus size={16} />
                </button>
              ))}
              <h3>Exercise library</h3>
              {library.map((e) => (
                <button
                  type="button"
                  className="pick"
                  key={e.id}
                  onClick={() =>
                    pick({ id: ids(), exercise_id: e.id, fromLibrary: true })
                  }
                >
                  <span>
                    {e.name}
                    <MuscleTags exercise={e} />
                  </span>{" "}
                  <Plus size={16} />
                </button>
              ))}
              {!library.length && <small>No matching exercises.</small>}
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="btn dashed"
            onClick={() => setChoosing(true)}
          >
            <Plus />
            Add exercise
          </button>
        )}
        <label>
          Rest after
          <select
            value={rest === "first" ? members[0].id : (rest ?? "")}
            onChange={(e) =>
              setRest(
                e.target.value === members[0].id
                  ? "first"
                  : e.target.value || null,
              )
            }
          >
            {members.map((m, i) => (
              <option key={m.id} value={m.id}>
                {i + 1}. {name(m)}
              </option>
            ))}
            <option value="">Off</option>
          </select>
        </label>
        <div className="actions end">
          {editing && (
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => void save(null)}
            >
              Ungroup exercises
            </button>
          )}
          <button
            type="button"
            className="btn primary"
            disabled={busy || members.length < 2}
            onClick={() => void save({ members, restAfter: rest })}
          >
            Save superset
          </button>
        </div>
      </div>
    </Modal>
  );
}
