import { expect, it } from "vitest";
import {
  append,
  emptyDevice,
  emptyJournal,
  entries,
  ids,
  move,
  newExercise,
  occurrences,
  start,
} from "../src/data/model";
import { ungroup } from "../src/data/supersets";
import {
  saveWorkoutRoutine,
  workoutRoutineChanges,
} from "../src/data/workout-routine";

function fixture() {
  const data = emptyJournal();
  const s = { data, local: emptyDevice(), owner: ids() };
  const original = start(s, null, 1);
  for (const name of ["Bench", "Row", "Press"]) {
    const exercise = newExercise(name);
    data.exercises[exercise.id] = exercise;
    append(s, exercise, true, 2);
  }
  const routineId = saveWorkoutRoutine(s, original, {
    kind: "create",
    name: "Upper",
  });
  const workout = start(s, routineId, 3);
  return {
    s,
    data,
    rows: occurrences(data, workout),
    template: entries(data, routineId),
    changes: () => workoutRoutineChanges(data, workout, routineId),
    save: () => saveWorkoutRoutine(s, workout, { kind: "update", routineId }),
  };
}

it("lists net changes to the current template without moving entries shifted by a removal", () => {
  const { data, rows, template, changes, save } = fixture();
  delete data.occurrences[rows[0].id];
  expect(changes()).toEqual(["Removed Bench from position 1"]);
  // An edit to the routine while the workout was open would also be overwritten.
  move(template, template[2].id, -1);
  expect(changes()).toEqual([
    "Removed Bench from position 1",
    "Reordered exercises · #1 Row, #2 Press",
  ]);
  save();
  expect(changes()).toEqual([]);
});

it("compares membership and rest even when a superset is rebuilt with a different ID", () => {
  const { rows, changes, save } = fixture();
  const [bench, row, press] = rows;
  bench.superset_id = row.superset_id = ids();
  save();
  bench.superset_id = row.superset_id = ids();
  expect(changes()).toEqual([]);
  row.superset_rest = true;
  expect(changes()).toEqual([
    "Bench + Row · Rest after Bench → Rest after Row",
  ]);
  save();
  press.superset_id = row.superset_id;
  expect(changes()).toEqual([
    "Changed superset from Bench + Row to Bench + Row + Press",
  ]);
  ungroup(rows);
  expect(changes()).toEqual(["Ungrouped Bench + Row"]);
});

it("identifies repeated exercises and distinguishes their rest choices", () => {
  const { s, data, rows, changes, save } = fixture();
  const first = rows[0];
  const copy = append(s, data.exercises[first.exercise_id], true, 4);
  expect(changes()).toEqual(["Added Bench at position 4"]);
  const second = data.occurrences[copy];
  second.rank = 1.5;
  first.superset_id = second.superset_id = ids();
  save();
  second.superset_rest = true;
  expect(changes()).toEqual([
    "Bench (#1) + Bench (#2) · Rest after Bench (#1) → Rest after Bench (#2)",
  ]);
  second.superset_rest = null;
  second.rank = 0.5;
  expect(changes()).toEqual([]);
});

it("preserves archived partners and never edits the template during preview", () => {
  const { data, rows, changes, save } = fixture();
  rows[0].superset_id = rows[1].superset_id = ids();
  save();
  data.exercises[rows[1].exercise_id].archived = true;
  expect(changes()).toEqual([]);
  delete data.occurrences[rows[0].id];
  const before = structuredClone(data);
  expect(changes()).toEqual([
    "Removed Bench from position 1",
    "Ungrouped Bench + Row (archived)",
  ]);
  expect(data).toEqual(before);
  save();
  expect(changes()).toEqual([]);
});

it("checks the rest choice among the remaining members when the original trigger is archived", () => {
  const { data, rows, changes, save } = fixture();
  const group = ids();
  for (const row of rows) row.superset_id = group;
  rows[0].superset_rest = true;
  save();
  data.exercises[rows[0].exercise_id].archived = true;
  expect(changes()).toEqual([]);
  rows[2].superset_rest = true;
  expect(changes()).toEqual([
    "Bench (archived) + Row + Press · Rest after Row → Rest after Press",
  ]);
  save();
  expect(changes()).toEqual([]);
});
