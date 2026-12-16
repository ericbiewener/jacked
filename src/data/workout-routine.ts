import { v5 } from "uuid";
import {
  type Entry,
  entries,
  ids,
  occurrences,
  type SessionData,
} from "./model";
import { exerciseBlocks, ungroup } from "./supersets";

export type RoutineChoice =
  | { kind: "skip" }
  | { kind: "update"; routineId: string }
  | { kind: "create"; name: string };

export function saveWorkoutRoutine(
  s: SessionData,
  workoutId: string,
  choice: Exclude<RoutineChoice, { kind: "skip" }>,
) {
  const workout = s.data.workouts[workoutId];
  if (!workout || s.local.active !== workoutId)
    throw Error("This workout is no longer active.");
  const routineId = choice.kind === "update" ? choice.routineId : ids();
  if (choice.kind === "create") {
    const name = choice.name.trim();
    if (!name) throw Error("Enter a routine name.");
    s.data.routines[routineId] = { id: routineId, name, is_combo: false };
  } else if (workout.routine_id !== routineId || !s.data.routines[routineId]) {
    throw Error("The original routine is no longer available.");
  } else if (s.data.routines[routineId].is_combo) {
    throw Error("Edit the linked routines to change this combo.");
  }

  const template = entries(s.data, routineId);
  const exercises = occurrences(s.data, workoutId).filter(
    (o) => !s.data.exercises[o.exercise_id].archived,
  );
  // Preserve template entry identity across reorders, including two copies of the same exercise.
  const byOccurrence = new Map(
    template.map((entry) => [v5(entry.id, workoutId), entry]),
  );
  const matched = exercises.map(
    (o) =>
      byOccurrence.get(o.id) ?? s.data.routine_entries[v5(o.id, routineId)],
  );
  const used = new Set(matched.map((e) => e?.id));
  const available = template.filter(
    (e) => !used.has(e.id) && !s.data.exercises[e.exercise_id].archived,
  );
  const next = exercises.map((o, i): Entry => {
    let source = matched[i];
    // Older workouts used random occurrence IDs. Match those entries by exercise and set target.
    if (!source) {
      const index = available.findIndex(
        (e) =>
          e.exercise_id === o.exercise_id && e.default_sets === o.default_sets,
      );
      if (index !== -1) [source] = available.splice(index, 1);
    }
    return {
      id: source?.id ?? v5(o.id, routineId),
      routine_id: routineId,
      exercise_id: o.exercise_id,
      superset_id: o.superset_id ?? null,
      superset_rest: o.superset_rest ?? null,
      rank: i + 1,
      default_sets: null,
    };
  });

  // Archived entries were skipped when starting this workout. Retain them in the original template.
  let cursor = 0;
  const updated: Entry[] = [];
  for (const entry of template) {
    if (s.data.exercises[entry.exercise_id].archived) updated.push(entry);
    else if (cursor < next.length) updated.push(next[cursor++]);
  }
  updated.push(...next.slice(cursor));
  for (const block of exerciseBlocks(updated)) {
    if (block.length === 1 && block[0].superset_id) ungroup(block);
  }
  const sameOrder =
    template.length === updated.length &&
    template.every((e, i) => e.id === updated[i].id);
  const keep = new Set(updated.map((e) => e.id));
  for (const e of template)
    if (!keep.has(e.id)) delete s.data.routine_entries[e.id];
  for (const [i, e] of updated.entries())
    s.data.routine_entries[e.id] = {
      ...e,
      rank: sameOrder ? template[i].rank : i + 1,
    };
  return routineId;
}
