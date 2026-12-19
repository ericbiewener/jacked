import { type FormEvent, useEffect, useMemo, useState } from "react";
import { setId, setPlans } from "../data/model";
import {
  type RoutineChoice,
  workoutRoutineChanges,
} from "../data/workout-routine";
import { Modal, useUI } from "./shared";

export interface FinishPrompt {
  workoutId: string;
  action: string;
  confirm: (choice: RoutineChoice) => Promise<boolean>;
}

export function FinishWorkout({
  prompt,
  onClose,
}: {
  prompt: FinishPrompt;
  onClose: () => void;
}) {
  const { s } = useUI();
  const [selected, setSelected] = useState<string | null>(null),
    [name, setName] = useState(""),
    [busy, setBusy] = useState(false);
  const w = s.data.workouts[prompt.workoutId],
    source = w?.routine_id ? s.data.routines[w.routine_id] : undefined,
    routine = source?.is_combo ? undefined : source;
  const changes = useMemo(
    () =>
      routine
        ? workoutRoutineChanges(s.data, prompt.workoutId, routine.id)
        : [],
    [s.data, prompt.workoutId, routine],
  );
  // A sync can change the offer while the dialog is open.
  const offer = routine ? JSON.stringify([routine.id, changes]) : "create";
  const save = selected === offer;
  useEffect(() => {
    if (s.local.active !== prompt.workoutId) onClose();
  }, [s.local.active, prompt.workoutId, onClose]);
  if (!w || s.local.active !== prompt.workoutId) return null;
  const hasDraft = Object.entries(s.local.sections).some(([id, view]) =>
    setPlans(view).some(({ rows }) =>
      Object.entries(rows).some(
        ([n, row]) =>
          (row.weight !== undefined ||
            row.copiedWeightKg != null ||
            row.stopwatchStartedAt != null ||
            row.amount.trim()) &&
          !s.data.completed_sets[setId(id, Number(n))],
      ),
    ),
  );
  const description =
    "The workout timer will stop. You can resume this session from Saved workouts." +
    (hasDraft ? " Entries in unfinished sets will be discarded." : "");
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const choice: RoutineChoice = !save
      ? { kind: "skip" }
      : routine
        ? { kind: "update", routineId: routine.id }
        : { kind: "create", name };
    setBusy(true);
    if (await prompt.confirm(choice)) onClose();
    else setBusy(false);
  }
  return (
    <Modal
      title={`${prompt.action}?`}
      description={description}
      onClose={onClose}
    >
      <form className="finish-form" onSubmit={submit}>
        {(!routine || changes.length > 0) && (
          <div className="routine-choice">
            <label>
              <input
                type="checkbox"
                checked={save}
                onChange={(e) => setSelected(e.target.checked ? offer : null)}
                aria-describedby={routine ? "routine-changes" : undefined}
              />
              <span>
                <strong>
                  {routine
                    ? `Update “${routine.name}” with this workout`
                    : "Save this workout as a new routine"}
                </strong>
                {!routine && (
                  <small>
                    {source?.is_combo
                      ? "Save a separate copy of these exercises. Your combo and its linked routines will stay unchanged."
                      : "Reuse these exercises in this order."}
                  </small>
                )}
              </span>
            </label>
            {routine && (
              <ul id="routine-changes" aria-label="Routine changes">
                {changes.map((change) => (
                  <li key={change}>{change}</li>
                ))}
              </ul>
            )}
          </div>
        )}
        {save && !routine && (
          <label>
            Routine name
            <input
              required
              pattern=".*\S.*"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Upper body"
            />
          </label>
        )}
        <div className="actions end">
          <button className="btn" type="button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={busy}>
            {save && prompt.action === "Finish workout"
              ? "Save routine and finish"
              : prompt.action}
          </button>
        </div>
      </form>
    </Modal>
  );
}
