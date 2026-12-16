import { describe, expect, it } from "vitest";
import { seedDemo } from "../src/data/demo";
import { diff, merge, resolve } from "../src/data/merge";
import {
  duplicateRoutine,
  emptyDevice,
  emptyJournal,
  entries,
  ids,
  occurrences,
  removeRoutine,
  routineBlocks,
  routineParts,
  saveRoutineParts,
  start,
} from "../src/data/model";
import { exerciseBlocks, restMember } from "../src/data/supersets";
import { saveWorkoutRoutine } from "../src/data/workout-routine";

function fixture() {
  const data = emptyJournal();
  const s = { data, local: emptyDevice(), owner: ids() };
  seedDemo(s);
  const [upper, lower] = Object.keys(data.routines);
  const combo = ids();
  data.routines[combo] = { id: combo, name: "Full body", is_combo: true };
  const link = (routine_id: string) => ({
    id: ids(),
    routine_id,
    combo_id: combo,
    rank: 0,
  });
  saveRoutineParts(data, combo, [], [link(upper), link(lower)]);
  return { s, data, upper, lower, combo, link };
}

describe("combo routines", () => {
  it("resolves current sources without changing past workouts or storing exercises on the combo", () => {
    const { s, data, upper, lower, combo } = fixture();
    const original = entries(data, upper).concat(entries(data, lower));
    const workout = start(s, combo, Date.now());
    const order = (id: string) =>
      occurrences(data, id).map((o) => o.exercise_id);
    expect(data.workouts[workout]).toMatchObject({
      name: "Full body",
      routine_id: combo,
    });
    expect(order(workout)).toEqual(original.map((e) => e.exercise_id));
    expect(() =>
      saveWorkoutRoutine(s, workout, { kind: "update", routineId: combo }),
    ).toThrow(/linked routines/);
    expect(entries(data, combo)).toEqual([]);
    const copy = duplicateRoutine(data, combo);
    const before = structuredClone(data);
    delete data.routine_entries[original[0].id];
    data.exercises[original[1].exercise_id].archived = true;
    const changes = diff(before, data).changes;
    expect(changes.routine_parts).toBeUndefined();
    expect(changes.routines).toBeUndefined();
    expect(order(workout)).toEqual(original.map((e) => e.exercise_id));
    for (const id of [combo, copy]) {
      expect(entries(data, id)).toEqual([]);
      expect(order(start(s, id, Date.now()))).toEqual(
        original.slice(2).map((e) => e.exercise_id),
      );
    }
  });

  it("keeps repeated sources and copied supersets in distinct blocks with their own rest choices", () => {
    const { s, data, upper, combo, link } = fixture();
    const [first, second] = entries(data, upper);
    first.superset_id = second.superset_id = ids();
    second.superset_rest = true;
    const copy = duplicateRoutine(data, upper);
    const parts = routineParts(data, combo);
    saveRoutineParts(data, combo, parts, [parts[0], link(copy), link(upper)]);
    const workout = start(s, combo, Date.now());
    const rows = occurrences(data, workout);
    expect(new Set(rows.map((o) => o.id)).size).toBe(9);
    const blocks = exerciseBlocks(rows);
    expect(blocks.map((block) => block.length)).toEqual([2, 1, 2, 1, 2, 1]);
    for (const pair of blocks.filter((block) => block.length > 1)) {
      expect(restMember(pair)).toBe(pair[1]);
      expect(pair[0].superset_id).not.toBe(first.superset_id);
    }
  });

  it("rejects incomplete, nested, missing and stale routine selections", () => {
    const { data, combo, upper, lower, link } = fixture();
    const initial = routineParts(data, combo);
    for (const parts of [
      [link(upper)],
      [link(upper), link(combo)],
      [link(ids()), link(upper)],
    ])
      expect(() => saveRoutineParts(data, combo, initial, parts)).toThrow();
    saveRoutineParts(data, combo, initial, [link(lower), link(upper)]);
    expect(() => saveRoutineParts(data, combo, initial, initial)).toThrow(
      /changed/,
    );
  });

  it("offers a single choice between deleting a combo and keeping its edited order", () => {
    const { data, combo, upper, link } = fixture();
    const before = structuredClone(data);
    const remote = structuredClone(before);
    removeRoutine(remote, combo);
    const parts = routineParts(data, combo);
    saveRoutineParts(data, combo, parts, [parts[1], parts[0], link(upper)]);
    for (const side of ["mine", "theirs"] as const) {
      const merged = merge(before, data, remote);
      expect(merged.conflicts).toHaveLength(1);
      resolve(merged.data, merged.conflicts[0], side);
      const expected = side === "mine" ? data : remote;
      expect(merged.data.routines).toEqual(expected.routines);
      expect(merged.data.routine_parts).toEqual(expected.routine_parts);
    }
  });

  it("removes only affected links when a source is deleted during an offline edit", () => {
    const { data, combo, upper, lower, link } = fixture();
    const before = structuredClone(data);
    const parts = routineParts(data, combo);
    saveRoutineParts(data, combo, parts, [parts[1], parts[0], link(upper)]);
    const remote = structuredClone(before);
    removeRoutine(remote, upper);
    for (const [a, b] of [
      [data, remote],
      [remote, data],
    ]) {
      const merged = merge(before, a, b);
      expect(merged.conflicts).toEqual([]);
      expect(routineParts(merged.data, combo).map((p) => p.routine_id)).toEqual(
        [lower],
      );
      expect(
        routineBlocks(merged.data, combo)
          .flat()
          .map((e) => e.exercise_id),
      ).toEqual(entries(data, lower).map((e) => e.exercise_id));
    }
    removeRoutine(data, combo);
    expect(data.routine_parts).toEqual({});
    expect(entries(data, upper)).toHaveLength(3);
    expect(entries(data, lower)).toHaveLength(3);
  });
});
