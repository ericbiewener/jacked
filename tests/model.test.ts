import { describe, expect, it } from "vitest";
import { machinesFor, saveMachines } from "../src/data/machines";
import { diff, merge, resolve } from "../src/data/merge";
import {
  addSetRow,
  append,
  changeUnit,
  complete,
  displayWeight,
  elapsed,
  emptyDevice,
  emptyJournal,
  entries,
  finishWorkout,
  ids,
  kilograms,
  move,
  newExercise,
  occurrences,
  previous,
  refreshMachines,
  removeRoutine,
  removeWorkoutRecords,
  resume,
  type SessionData,
  selectMachine,
  sets,
  start,
  suggestedWeightKg,
  supersetRounds,
  undo,
  workoutRecords,
} from "../src/data/model";
import { ptForDay, ptReminderPlan, togglePT } from "../src/data/pt";
import { cycleDay, planDay } from "../src/data/schedule";
import {
  applySupersetEdit,
  exerciseBlocks,
  moveExerciseBlock,
} from "../src/data/supersets";
import { saveWorkoutRoutine } from "../src/data/workout-routine";

function fixture() {
  const s: SessionData = {
      data: emptyJournal(),
      local: emptyDevice(),
      owner: ids(),
    },
    exercise = newExercise("Bench press");
  s.data.exercises[exercise.id] = exercise;
  return { s, exercise };
}
describe("exercise machines", () => {
  it("isolates draft weights, completed sets and historical suggestions, including after undo and resume", () => {
    const { s, exercise } = fixture();
    const a = { id: ids(), name: "Cable" },
      b = { id: ids(), name: "Plate" };
    saveMachines(s.data, exercise.id, [], [a, b]);
    const workout = start(s, null, 10);
    const id = append(s, exercise, true, 11);
    const o = s.data.occurrences[id];
    const view = s.local.sections[id];
    view.rows[1].weight = "100";
    selectMachine(s, o, b.id);
    changeUnit(s, "kg");
    expect(view.rows[1].weight).toBeUndefined();
    selectMachine(s, o, a.id);
    expect(view.rows[1].weight).toBe(displayWeight(kilograms(100, "lb"), "kg"));
    Object.assign(view.rows[1], { weight: "40", amount: "8" });
    complete(s, id, 1, true, 12);
    addSetRow(s, id);
    selectMachine(s, o, b.id);
    expect(view.rows[2].amount).toBe("");
    expect(suggestedWeightKg(s, id, 2, view.rows[2])).toBeUndefined();
    Object.assign(view.rows[2], { weight: "65", amount: "12" });
    complete(s, id, 2, true, 13);
    selectMachine(s, o, a.id);
    addSetRow(s, id);
    expect(suggestedWeightKg(s, id, 3, view.rows[3])).toBe(40);
    undo(s, sets(s.data, id)[1].id);
    expect(view.machineId).toBe(b.id);
    expect(view.rows[2]).toMatchObject({ weight: "65", amount: "12" });
    complete(s, id, 2, true, 14);
    finishWorkout(s, 15);
    resume(s, workout, 16);
    expect(s.local.sections[id].machineId).toBe(b.id);
    expect(previous(s.data, exercise, 20)).toEqual([]);
    expect(previous(s.data, exercise, 20, a.id)).toMatchObject([
      { weight_kg: 40, amount: 8 },
    ]);
    expect(previous(s.data, exercise, 20, b.id)).toMatchObject([
      { weight_kg: 65, amount: 12 },
    ]);
    exercise.tracking = "timed";
    expect(previous(s.data, exercise, 20, b.id)).toEqual([]);
  });

  it("archives options without losing offline sets and restores them by name", () => {
    const { s, exercise } = fixture();
    const machine = { id: ids(), name: "Stack" };
    saveMachines(s.data, exercise.id, [], [machine]);
    start(s, null, 10);
    const id = append(s, exercise, false, 11);
    const base = structuredClone(s.data);
    const remote = structuredClone(base);
    saveMachines(remote, exercise.id, [machine], []);
    s.local.sections[id].rows[1].amount = "7";
    complete(s, id, 1, true, 12);
    const result = merge(base, s.data, remote);
    expect(result.conflicts).toEqual([]);
    s.data = result.data;
    refreshMachines(s);
    expect(s.local.sections[id].machineId).toBeNull();
    expect(machinesFor(s.data, exercise.id)).toEqual([]);
    expect(sets(s.data, id)[0].machine_id).toBe(machine.id);
    saveMachines(s.data, exercise.id, [], [{ id: ids(), name: " STACK " }]);
    refreshMachines(s);
    expect(s.local.sections[id].machineId).toBe(machine.id);
    start(s, null, 20);
    const next = append(s, exercise, true, 21);
    expect(s.local.sections[next].rows[1].previous?.amount).toBe(7);
  });
});

it("merges each muscle group independently across offline devices", () => {
  const { s, exercise } = fixture();
  const chest = 1,
    arms = 4,
    shoulders = 32;
  expect(exercise.muscle_groups).toBeNull();
  exercise.muscle_groups = chest;
  const base = structuredClone(s.data);
  const other = structuredClone(s.data);
  exercise.muscle_groups = arms;
  other.exercises[exercise.id].muscle_groups = chest | shoulders;
  for (const [a, b] of [
    [s.data, other],
    [other, s.data],
  ]) {
    const merged = merge(base, a, b);
    expect(merged.conflicts).toEqual([]);
    expect(merged.data.exercises[exercise.id].muscle_groups).toBe(
      arms | shoulders,
    );
  }
  exercise.muscle_groups = null;
  expect(
    merge(base, s.data, other).data.exercises[exercise.id].muscle_groups,
  ).toBe(shoulders);
});

it("merges PT sets started independently on two offline devices into one day", () => {
  const { s, exercise } = fixture();
  const other = newExercise("Row");
  exercise.pt_weekdays = 0;
  other.pt_weekdays = 0;
  s.data.exercises[other.id] = other;
  const base = structuredClone(s.data);
  const second = structuredClone(s);
  const midnight = new Date(2026, 11, 15).getTime();
  const today = ptForDay(s, midnight);
  for (const [device, entry, time] of [
    [s, today[0], midnight + 1000],
    [second, today[1], midnight + 2000],
  ] as const) {
    togglePT(device, entry.pt, time);
    const id = entry.pt.occurrence.id;
    expect(device.data.workouts).toEqual({});
    const view = device.local.pt?.[id];
    if (!view) throw Error("Missing PT draft");
    view.rows[1].amount = "12";
    complete(device, id, 1, true, time);
    expect(device.local.active).toBeNull();
  }
  const merged = merge(base, s.data, second.data);
  expect(merged.conflicts).toEqual([]);
  expect(Object.values(merged.data.workouts)).toMatchObject([
    { pt_date: "2026-12-15", started_at: midnight + 1000 },
  ]);
  s.data = merged.data;
  expect(ptForDay(s, midnight).map((row) => row.sources[0].count)).toEqual([
    1, 1,
  ]);
  expect(ptReminderPlan(s.data)).toEqual([
    { name: "Bench press", days: 127, completedAt: midnight + 1000 },
    { name: "Row", days: 127, completedAt: midnight + 2000 },
  ]);
  s.data.exercises[other.id].archived = true;
  s.data.exercises[exercise.id].pt_weekdays = null;
  expect(ptForDay(s, midnight)).toEqual([]);
  expect(ptReminderPlan(s.data)).toEqual([]);
  expect(Object.values(s.data.completed_sets)).toHaveLength(2);
});

describe("two-week schedule", () => {
  it("wraps after day 14 and advances by local dates across DST changes", () => {
    for (const [year, month, date] of [
      [2026, 2, 1],
      [2026, 9, 25],
      [2026, 11, 25],
    ]) {
      const first = cycleDay(new Date(year, month, date));
      for (let offset = 0; offset <= 28; offset++) {
        expect(cycleDay(new Date(year, month, date + offset, 23, 59))).toBe(
          ((first - 1 + offset) % 14) + 1,
        );
      }
    }
  });
  it("merges edits to different days, resolves competing assignments, and clears deleted routines", () => {
    const { s } = fixture();
    const upper = ids(),
      lower = ids();
    s.data.routines[upper] = { id: upper, name: "Upper", is_combo: false };
    s.data.routines[lower] = { id: lower, name: "Lower", is_combo: false };
    const base = structuredClone(s.data);
    const other = structuredClone(s);
    planDay(s, 1, upper);
    planDay(other, 8, lower);
    const merged = merge(base, s.data, other.data);
    expect(merged.conflicts).toEqual([]);
    expect(Object.values(merged.data.schedule_days)).toHaveLength(2);
    planDay(other, 1, lower);
    const clash = merge(base, s.data, other.data);
    expect(clash.conflicts).toHaveLength(1);
    resolve(clash.data, clash.conflicts[0], "theirs");
    expect(clash.data.schedule_days).toEqual(other.data.schedule_days);
    removeRoutine(other.data, upper);
    planDay(s, 3, upper);
    const removed = merge(base, s.data, other.data);
    expect(
      Object.values(removed.data.schedule_days).some(
        (p) => p.routine_id === upper,
      ),
    ).toBe(false);
    removeRoutine(clash.data, lower);
    expect(clash.data.schedule_days).toEqual({});
  });
});
describe("workout journal", () => {
  it("plans one superset round with no history and uses the highest set number across members", () => {
    const { s, exercise } = fixture();
    const partner = newExercise("Row");
    s.data.exercises[partner.id] = partner;
    const first = start(s, null, 10);
    append(s, exercise, true, 11);
    const row = append(s, partner, true, 12);
    expect(supersetRounds(s, occurrences(s.data, first)).last).toBe(1);

    s.local.sections[row].rows[3] = { weight: "45", amount: "8", unit: "lb" };
    complete(s, row, 3, true, 13);
    const next = start(s, null, 20);
    append(s, exercise, true, 21);
    append(s, partner, true, 22);
    expect(supersetRounds(s, occurrences(s.data, next)).last).toBe(3);
  });
  it("moves a superset together and starts rest after either exercise once ungrouped", () => {
    const { s, exercise } = fixture();
    exercise.rest_seconds = 30;
    const workout = start(s, null, 10);
    const first = append(s, exercise, true, 11);
    const single = append(s, exercise, false, 12);
    const second = append(s, exercise, false, 13);
    const rows = occurrences(s.data, workout);
    const pair = [rows[0], rows[2]];
    const unexpectedAddition = () => {
      throw Error("Unexpected library addition");
    };
    applySupersetEdit(
      rows,
      [rows[0]],
      { members: pair, restAfter: "first" },
      unexpectedAddition,
    );
    expect(rows.map((o) => o.id)).toEqual([first, second, single]);
    moveExerciseBlock(rows, single, first);
    expect(occurrences(s.data, workout).map((o) => o.id)).toEqual([
      single,
      first,
      second,
    ]);
    const log = (id: string, n: number, now: number) => {
      s.local.sections[id].rows[n] = { weight: "10", amount: "8", unit: "lb" };
      complete(s, id, n, false, now);
    };
    log(first, 1, 1000);
    expect(s.local.timer?.end).toBe(31000);
    log(second, 1, 2000);
    expect(s.local.timer?.end).toBe(31000);
    applySupersetEdit(rows, pair, null, unexpectedAddition);
    log(first, 2, 3000);
    expect(s.local.timer?.end).toBe(33000);
    log(second, 2, 4000);
    expect(s.local.timer?.end).toBe(34000);
    expect(sets(s.data, first)).toHaveLength(2);
    expect(sets(s.data, second)).toHaveLength(2);
  });
  it("keeps a routine's pairing when one partner was archived during a workout", () => {
    const { s, exercise } = fixture();
    const partner = newExercise("Row");
    s.data.exercises[partner.id] = partner;
    const workout = start(s, null, 10);
    append(s, exercise, true, 11);
    append(s, partner, true, 12);
    const rows = occurrences(s.data, workout);
    applySupersetEdit(
      rows,
      [rows[0]],
      { members: rows, restAfter: rows[1].id },
      () => {
        throw Error("Unexpected library addition");
      },
    );
    const routine = saveWorkoutRoutine(s, workout, {
      kind: "create",
      name: "Upper",
    });
    partner.archived = true;
    const one = start(s, routine, 20);
    expect(occurrences(s.data, one)).toHaveLength(1);
    saveWorkoutRoutine(s, one, { kind: "update", routineId: routine });
    partner.archived = false;
    const next = start(s, routine, 30);
    const blocks = exerciseBlocks(occurrences(s.data, next));
    expect(blocks).toHaveLength(1);
    expect(blocks[0].map((row) => row.superset_rest)).toEqual([null, true]);
  });
  it("logs omitted and cleared weights as zero and rejects an invalid weight", () => {
    const { s, exercise } = fixture();
    start(s, null, 1);
    const occ = append(s, exercise, true, 2);
    const rows = s.local.sections[occ].rows;
    rows[1].amount = "8";
    complete(s, occ, 1, true, 1000);
    expect(sets(s.data, occ)[0]).toMatchObject({ weight_kg: 0, amount: 8 });
    expect(s.local.timer?.end).toBe(91000);

    rows[2] = { weight: "25", amount: "6", unit: "lb" };
    complete(s, occ, 2, false, 2000);
    addSetRow(s, occ);
    rows[3].weight = "-1";
    rows[3].amount = "7";
    expect(() => complete(s, occ, 3, true, 3000)).toThrow(/weight/);
    complete(s, occ, 3, false, 3000);
    expect(sets(s.data, occ)).toHaveLength(2);
    rows[3].weight = "";
    complete(s, occ, 3, false, 4000);
    expect(sets(s.data, occ)[2]).toMatchObject({ weight_kg: 0, amount: 7 });
    expect(s.local.timer?.end).toBe(94000);
  });
  it("copies the preceding row's weight in the current unit when adding a set", () => {
    const { s, exercise } = fixture();
    start(s, null, 10);
    const occ = append(s, exercise, true, 11);
    const rows = s.local.sections[occ].rows;
    addSetRow(s, occ);
    expect(rows[2].weight).toBeUndefined();

    rows[2].weight = "72.5";
    addSetRow(s, occ);
    expect(rows[3]).toMatchObject({
      copiedWeightKg: kilograms(72.5, "lb"),
      amount: "",
      unit: "lb",
    });

    rows[3].amount = "8";
    complete(s, occ, 3, false, 20);
    const recorded = sets(s.data, occ)[0];
    expect(recorded.weight_kg).toBe(kilograms(72.5, "lb"));
    recorded.weight_kg = 32.5;
    changeUnit(s, "kg");
    addSetRow(s, occ);
    expect(rows[4]).toMatchObject({
      copiedWeightKg: 32.5,
      amount: "",
      unit: "kg",
    });
    recorded.weight_kg = 0;
    rows[4].amount = "6";
    complete(s, occ, 4, false, 30);
    expect(sets(s.data, occ)[1]).toMatchObject({ weight_kg: 0, amount: 6 });
  });
  it("uses the final set's weight and each set's own reps from the latest matching occurrence", () => {
    const { s, exercise: e } = fixture(),
      w = start(s, null, 10);
    const a = append(s, e, false, 11),
      b = append(s, e, true, 12);
    function log(
      o: string,
      n: number,
      weight: string,
      amount: string,
      time: number,
    ) {
      s.local.sections[o].rows[n] = { weight, amount, unit: "lb" };
      complete(s, o, n, false, time);
    }
    log(a, 1, "300", "20", 30);
    log(b, 3, "80", "6", 40);
    log(b, 1, "100", "10", 45);
    move(occurrences(s.data, w), b, -1);
    expect(occurrences(s.data, w).map((o) => o.id)).toEqual([b, a]);
    finishWorkout(s, 50);
    resume(s, w, 60);
    expect(occurrences(s.data, w)).toHaveLength(2);
    start(s, null, 100);
    const c = append(s, e, false, 101);
    expect(Object.keys(s.local.sections[c].rows)).toEqual(["1", "2", "3"]);
    complete(s, c, 1, false, 110);
    expect(sets(s.data, c)).toHaveLength(0);
    complete(s, c, 1, true, 112);
    expect(sets(s.data, c)[0]).toMatchObject({
      weight_kg: kilograms(80, "lb"),
      amount: 10,
    });
    expect(() => complete(s, c, 2, true, 113)).toThrow(/reps or seconds/);
    s.local.sections[c].rows[3].weight = "85";
    complete(s, c, 3, true, 120);
    const saved = sets(s.data, c)[1];
    expect([displayWeight(saved.weight_kg, "lb"), saved.amount]).toEqual([
      "85",
      6,
    ]);
    const deadline = s.local.timer?.end;
    complete(s, c, 3, true, 150);
    expect(s.local.timer?.end).toBe(deadline);
    undo(s, sets(s.data, c)[0].id);
    expect(s.local.timer?.end).toBe(deadline);
    undo(s, saved.id);
    expect(s.local.timer).toBeNull();
    complete(s, c, 3, true, 170);
    expect(sets(s.data, c)[0].id).toBe(saved.id);
    s.local.sections[c].rows[2].amount = "8";
    complete(s, c, 2, true, 180);
    expect(sets(s.data, c)[0]).toMatchObject({
      set_number: 2,
      weight_kg: kilograms(80, "lb"),
      amount: 8,
    });
  });
  it("rejects invalid explicit inputs, accepts bodyweight timed sets, preserves historical tracking", () => {
    const { s, exercise: e } = fixture();
    e.tracking = "timed";
    e.rest_seconds = 15;
    start(s, null, 5);
    const a = append(s, e, false, 7),
      row = s.local.sections[a].rows[1];
    row.amount = "1.5";
    expect(() => complete(s, a, 1, true, 10)).toThrow();
    row.amount = "45";
    complete(s, a, 1, false, 11);
    expect(sets(s.data, a)[0]).toMatchObject({
      tracking: "timed",
      weight_kg: 0,
      amount: 45,
    });
    expect(s.local.timer?.end).toBe(15011);
    e.tracking = "reps";
    start(s, null, 100);
    const b = append(s, e, true, 120);
    expect(s.local.sections[b].rows[1].previous).toBeUndefined();
  });
  it("skips archived entries, retains repeated exercises and zero-set workouts", () => {
    const { s, exercise: e } = fixture(),
      r = ids();
    s.data.routines[r] = { id: r, name: "Chest", is_combo: false };
    for (const n of [1, 2]) {
      const id = ids();
      s.data.routine_entries[id] = {
        id,
        routine_id: r,
        exercise_id: e.id,
        default_sets: n,
        superset_id: null,
        superset_rest: null,
        rank: n,
      };
    }
    const w = start(s, r, 10);
    expect(
      occurrences(s.data, w).map((o) =>
        Object.keys(s.local.sections[o.id].rows),
      ),
    ).toEqual([["1"], ["1"]]);
    finishWorkout(s, 12);
    e.archived = true;
    const w2 = start(s, r, 14);
    expect(occurrences(s.data, w2)).toHaveLength(0);
    resume(s, w, 20);
    expect(occurrences(s.data, w)).toHaveLength(2);
  });
  it("sums the union of active intervals across days", () => {
    const { s } = fixture(),
      w = start(s, null, 1000);
    const i = ids();
    s.data.intervals[i] = {
      id: i,
      workout_id: w,
      started_at: 2000,
      ended_at: 9000,
    };
    finishWorkout(s, 2401000);
    resume(s, w, 86400000);
    finishWorkout(s, 86700000);
    expect(elapsed(s.data, w)).toBe(2700);
    expect(s.data.workouts[w].started_at).toBe(1000);
  });
  it("updates the original template with reordered, removed and added occurrences", () => {
    const { s, exercise } = fixture();
    const archived = newExercise("Archived press");
    archived.archived = true;
    s.data.exercises[archived.id] = archived;
    const routineId = ids();
    s.data.routines[routineId] = {
      id: routineId,
      name: "Upper",
      is_combo: false,
    };
    const template = [null, 2, 3, 4].map((count, i) => {
      const id = ids();
      s.data.routine_entries[id] = {
        id,
        routine_id: routineId,
        exercise_id: i === 1 ? archived.id : exercise.id,
        rank: i + 1,
        default_sets: count,
        superset_id: null,
        superset_rest: null,
      };
      return id;
    });
    const workoutId = start(s, routineId, 10);
    const [, second, third] = occurrences(s.data, workoutId);
    move(occurrences(s.data, workoutId), second.id, -1);
    delete s.data.occurrences[third.id];
    append(s, exercise, true, 11);
    const choice = { kind: "update", routineId } as const;
    saveWorkoutRoutine(s, workoutId, choice);
    const updated = entries(s.data, routineId);
    expect(updated.map((e) => e.id).slice(0, 3)).toEqual([
      template[2],
      template[1],
      template[0],
    ]);
    expect(updated.map((e) => e.default_sets)).toEqual([null, 2, null, null]);
    expect(s.data.routine_entries[template[3]]).toBeUndefined();
    saveWorkoutRoutine(s, workoutId, choice);
    expect(entries(s.data, routineId)).toEqual(updated);
  });
  it("uses recorded history when starting an older routine and preserves its entry ID on update", () => {
    const { s, exercise } = fixture();
    const routineId = ids(),
      id = ids();
    s.data.routines[routineId] = {
      id: routineId,
      name: "Legacy",
      is_combo: false,
    };
    s.data.routine_entries[id] = {
      id,
      routine_id: routineId,
      exercise_id: exercise.id,
      rank: 7,
      default_sets: 1,
      superset_id: null,
      superset_rest: null,
    };
    const workoutId = start(s, null, 1);
    s.data.workouts[workoutId].routine_id = routineId;
    const occ = append(s, exercise, false, 2);
    s.data.occurrences[occ].default_sets = 1;
    s.local.sections[occ].rows[3] = { weight: "25", amount: "8", unit: "lb" };
    complete(s, occ, 3, true, 3);
    finishWorkout(s, 4);
    const next = start(s, routineId, 5);
    const [nextExercise] = occurrences(s.data, next);
    expect(Object.keys(s.local.sections[nextExercise.id].rows)).toEqual([
      "1",
      "2",
      "3",
    ]);
    expect(s.local.sections[nextExercise.id].rows[3].previous?.amount).toBe(8);
    resume(s, workoutId, 6);
    saveWorkoutRoutine(s, workoutId, { kind: "update", routineId });
    expect(entries(s.data, routineId)).toEqual([
      {
        id,
        routine_id: routineId,
        exercise_id: exercise.id,
        rank: 7,
        default_sets: null,
        superset_id: null,
        superset_rest: null,
      },
    ]);
    expect(sets(s.data, occ)[0]).toMatchObject({ set_number: 3, amount: 8 });
  });
});
describe("three-way sync", () => {
  const s = fixture(),
    w = start(s.s, null, 10),
    o = append(s.s, s.exercise, false, 11);
  Object.assign(s.s.local.sections[o].rows[1], { weight: "25", amount: "12" });
  complete(s.s, o, 1, true, 12);
  const base = s.s.data,
    id = sets(base, o)[0].id;
  it("merges independent fields, and preserves both versions of a conflict", () => {
    const local = structuredClone(base),
      remote = structuredClone(base);
    local.completed_sets[id].weight_kg = 20;
    remote.completed_sets[id].amount = 9;
    const merged = merge(base, local, remote);
    expect(merged.conflicts).toHaveLength(0);
    expect(merged.data.completed_sets[id]).toMatchObject({
      amount: 9,
      weight_kg: 20,
      completed_at: 12,
    });
    remote.completed_sets[id].weight_kg = 30;
    const both = merge(base, local, remote);
    expect(both.conflicts[0]).toMatchObject({
      field: "weight_kg",
      mine: 20,
      theirs: 30,
    });
    resolve(both.data, both.conflicts[0], "theirs");
    expect(diff(remote, both.data).count).toBe(0);
  });
  it("retains an edit concurrent with deletion, and handles retries idempotently", () => {
    const local = structuredClone(base),
      remote = structuredClone(base);
    delete local.completed_sets[id];
    remote.completed_sets[id].amount = 8;
    const both = merge(base, local, remote);
    expect(both.conflicts[0].mine).toBeNull();
    resolve(both.data, both.conflicts[0], "theirs");
    expect(both.data.completed_sets[id].amount).toBe(8);
    expect(diff(local, merge(base, local, local).data).count).toBe(0);
    expect(base.workouts[w]).toBeDefined();
  });
  it("merges an offline subtitle edit from a journal cached before subtitles existed", () => {
    const { s, exercise } = fixture();
    const server = structuredClone(s.data);
    server.exercises[exercise.id].notes = "New note";
    Reflect.deleteProperty(exercise, "subtitle");
    const cached = structuredClone(s.data);
    exercise.subtitle = "Neutral grip";
    const updated = merge(cached, s.data, server);
    expect(updated.conflicts).toEqual([]);
    expect(updated.data.exercises[exercise.id]).toMatchObject({
      subtitle: "Neutral grip",
      notes: "New note",
    });
  });
});
it("keeps a concurrently logged set when another device removes the empty occurrence", () => {
  const { s, exercise } = fixture();
  start(s, null, 10);
  const id = append(s, exercise, false, 11),
    base = structuredClone(s.data);
  const removed = structuredClone(base);
  delete removed.occurrences[id];
  Object.assign(s.local.sections[id].rows[1], { weight: "50", amount: "5" });
  complete(s, id, 1, true, 12);
  for (const [mine, theirs] of [
    [s.data, removed],
    [removed, s.data],
  ]) {
    const merged = merge(base, mine, theirs);
    expect(merged.data.occurrences[id].exercise_id).toBe(exercise.id);
    expect(sets(merged.data, id)).toHaveLength(1);
  }
});
it("preserves workouts started offline when the routine is deleted on another device", () => {
  const { s, exercise } = fixture();
  const id = ids(),
    entry = ids();
  s.data.routines[id] = { id, name: "Pull", is_combo: false };
  s.data.routine_entries[entry] = {
    id: entry,
    routine_id: id,
    exercise_id: exercise.id,
    rank: 1,
    default_sets: null,
    superset_id: null,
    superset_rest: null,
  };
  const base = structuredClone(s.data);
  const remote = structuredClone(base);
  delete remote.routines[id];
  delete remote.routine_entries[entry];
  const w = start(s, id, 50);
  const m = merge(base, s.data, remote);
  expect(m.data.workouts[w].routine_id).toBeNull();
  expect(occurrences(m.data, w)).toHaveLength(1);
  expect(m.data.routines[id]).toBeUndefined();
});

it("resolves a workout deletion racing an edited set and a new occurrence as one decision", () => {
  const { s, exercise } = fixture();
  const workout = start(s, null, 10),
    original = append(s, exercise, false, 11);
  Object.assign(s.local.sections[original].rows[1], {
    weight: "50",
    amount: "5",
  });
  complete(s, original, 1, true, 12);
  const base = structuredClone(s.data),
    deleted = structuredClone(base);
  removeWorkoutRecords(deleted, workoutRecords(deleted, workout));
  const added = append(s, exercise, true, 13);
  Object.assign(s.local.sections[added].rows[1], { weight: "60", amount: "5" });
  complete(s, added, 1, true, 14);
  sets(s.data, original)[0].amount = 8;
  for (const deleteSide of ["mine", "theirs"] as const) {
    const local = deleteSide === "mine" ? deleted : s.data,
      server = deleteSide === "mine" ? s.data : deleted;
    const { data, conflicts } = merge(base, local, server);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]).toMatchObject({ table: "workouts", id: workout });
    const keep = structuredClone(data);
    resolve(keep, conflicts[0], deleteSide === "mine" ? "theirs" : "mine");
    expect(workoutRecords(keep, workout)).toEqual(
      workoutRecords(s.data, workout),
    );
    resolve(data, conflicts[0], deleteSide);
    expect(workoutRecords(data, workout)).toEqual(
      workoutRecords(deleted, workout),
    );
    expect(Object.keys(data.occurrences)).toHaveLength(0);
    expect(Object.keys(data.completed_sets)).toHaveLength(0);
  }
});
