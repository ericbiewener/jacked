import { v5 } from "uuid";
import { pruneComboSupersets } from "./combo-supersets";
import {
  type Entry,
  entries,
  ids,
  type Journal,
  occurrences,
  type SessionData,
} from "./model";
import { exerciseBlocks, restMember, ungroup } from "./supersets";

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

  const { template, updated } = workoutRoutineEntries(
    s.data,
    workoutId,
    routineId,
  );
  const keep = new Set(updated.map((e) => e.id));
  for (const e of template)
    if (!keep.has(e.id)) delete s.data.routine_entries[e.id];
  for (const e of updated) s.data.routine_entries[e.id] = e;
  pruneComboSupersets(s.data);
  return routineId;
}

// Build the same proposed entries for the finish dialog and the eventual save.
function workoutRoutineEntries(
  data: Journal,
  workoutId: string,
  routineId: string,
) {
  const template = entries(data, routineId);
  const exercises = occurrences(data, workoutId).filter(
    (o) => !data.exercises[o.exercise_id].archived,
  );
  // Preserve template entry identity across reorders, including two copies of the same exercise.
  const byOccurrence = new Map(
    template.map((entry) => [v5(entry.id, workoutId), entry]),
  );
  const matched = exercises.map(
    (o) => byOccurrence.get(o.id) ?? data.routine_entries[v5(o.id, routineId)],
  );
  const used = new Set(matched.map((e) => e?.id));
  const available = template.filter(
    (e) => !used.has(e.id) && !data.exercises[e.exercise_id].archived,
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
    if (data.exercises[entry.exercise_id].archived) updated.push({ ...entry });
    else if (cursor < next.length) updated.push(next[cursor++]);
  }
  updated.push(...next.slice(cursor));
  for (const block of exerciseBlocks(updated)) {
    if (block.length === 1 && block[0].superset_id) ungroup(block);
  }
  const sameOrder =
    template.length === updated.length &&
    template.every((e, i) => e.id === updated[i].id);
  for (const [i, e] of updated.entries())
    e.rank = sameOrder ? template[i].rank : i + 1;
  return { template, updated };
}

function describeSupersets(data: Journal, rows: Entry[]) {
  const label = (e: Entry) => {
    const exercise = data.exercises[e.exercise_id];
    const repeated = rows.some(
      (other) =>
        other !== e && data.exercises[other.exercise_id].name === exercise.name,
    );
    const name = repeated
      ? `${exercise.name} (#${rows.indexOf(e) + 1})`
      : exercise.name;
    return exercise.archived ? `${name} (archived)` : name;
  };
  return exerciseBlocks(rows)
    .filter((block) => block.length > 1)
    .map((block) => {
      // Archived partners stay in the template but cannot start a rest timer.
      const trigger = restMember(
        block.filter((e) => !data.exercises[e.exercise_id].archived),
      );
      return {
        id: block[0].superset_id,
        members: block
          .map((e) => e.id)
          .sort()
          .join(","),
        label: block.map(label).join(" + "),
        trigger,
        rest: trigger ? `Rest after ${label(trigger)}` : "Rest off",
      };
    });
}

export function workoutRoutineChanges(
  data: Journal,
  workoutId: string,
  routineId: string,
) {
  const { template, updated } = workoutRoutineEntries(
    data,
    workoutId,
    routineId,
  );
  const changes: string[] = [];
  const name = (e: Entry) => data.exercises[e.exercise_id].name;

  if (
    template.length === updated.length &&
    template.every((e, i) => e.exercise_id === updated[i].exercise_id)
  ) {
    // Swapping identical copies or replacing an entry in place has no effect
    // on the exercise list. Compare their superset roles by position.
    updated.forEach((e, i) => {
      e.id = template[i].id;
    });
  } else {
    const before = new Map(template.map((e) => [e.id, e.exercise_id]));
    const after = new Map(updated.map((e) => [e.id, e.exercise_id]));
    const retained: Entry[] = [];
    for (const [i, e] of template.entries()) {
      if (after.get(e.id) !== e.exercise_id)
        changes.push(`Removed ${name(e)} from position ${i + 1}`);
      else if (!data.exercises[e.exercise_id].archived) retained.push(e);
    }
    // Inserting or removing an exercise can shift every subsequent position.
    // Only report a reorder if the retained exercises changed relative order.
    const reordered: string[] = [];
    let cursor = 0;
    for (const [i, e] of updated.entries()) {
      if (data.exercises[e.exercise_id].archived) continue;
      if (before.get(e.id) !== e.exercise_id)
        changes.push(`Added ${name(e)} at position ${i + 1}`);
      else if (retained[cursor++].exercise_id !== e.exercise_id)
        reordered.push(`#${i + 1} ${name(e)}`);
    }
    if (reordered.length)
      changes.push(`Reordered exercises · ${reordered.join(", ")}`);
  }

  const previous = describeSupersets(data, template);
  for (const block of describeSupersets(data, updated)) {
    // Recreating a superset can give the same group a new ID.
    const match =
      previous.find((old) => old.members === block.members) ??
      previous.find((old) => old.id === block.id);
    if (!match) {
      changes.push(`Created superset with ${block.label}. ${block.rest}`);
      continue;
    }
    previous.splice(previous.indexOf(match), 1);
    if (match.members !== block.members)
      changes.push(`Changed superset from ${match.label} to ${block.label}`);
    if (match.trigger?.id !== block.trigger?.id)
      changes.push(`${block.label} · ${match.rest} → ${block.rest}`);
    else if (!!match.trigger?.superset_rest !== !!block.trigger?.superset_rest)
      changes.push(
        `${block.label} · ${block.trigger?.superset_rest ? block.rest : "Rest after the first exercise"}`,
      );
  }
  for (const block of previous) changes.push(`Ungrouped ${block.label}`);
  return changes;
}
