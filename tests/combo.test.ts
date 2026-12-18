import { describe, expect, it } from "vitest";
import {
  comboEntry,
  customizeSuperset,
  pruneComboSupersets,
} from "../src/data/combo-supersets";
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
      [],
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

function withPartners() {
  const f = fixture();
  const [part] = routineParts(f.data, f.combo);
  const [entry] = entries(f.data, f.upper);
  const source = comboEntry(part, entry);
  const [a, b] = entries(f.data, f.lower);
  const custom = customizeSuperset(part, entry, {
    members: [a, source, b],
    restAfter: b.id,
  });
  f.data.combo_supersets[custom.id] = custom;
  return { ...f, part, entry, a, b, custom };
}

describe("combo supersets", () => {
  it("keeps partners and rest on one occurrence through source and link reorders", () => {
    const { s, data, combo, upper, part, entry, a, b, link } = withPartners();
    const parts = routineParts(data, combo);
    const second = link(upper);
    saveRoutineParts(data, combo, parts, [second, part]);
    entry.rank = 4;
    const repeated = { ...entry, id: ids(), rank: 5 };
    data.routine_entries[repeated.id] = repeated;
    const before = structuredClone(data.routine_entries);
    const blocks = routineBlocks(data, combo);
    expect(blocks.map((rows) => rows.length)).toEqual([1, 1, 1, 1, 1, 1, 3, 1]);
    expect(blocks[6].map((row) => row.exercise_id)).toEqual([
      a.exercise_id,
      entry.exercise_id,
      b.exercise_id,
    ]);
    expect(restMember(blocks[6])).toBe(blocks[6][2]);
    const workout = start(s, combo, Date.now());
    const rows = occurrences(data, workout);
    expect(new Set(rows.map((row) => row.id)).size).toBe(10);
    const group = exerciseBlocks(rows)[6];
    expect(restMember(group)).toBe(group[2]);
    expect(data.routine_entries).toEqual(before);
    expect(
      routineBlocks(data, upper).every((block) => block.length === 1),
    ).toBe(true);

    saveRoutineParts(data, combo, routineParts(data, combo), [second]);
    expect(data.combo_supersets).toEqual({});
    expect(routineBlocks(data, combo).flat()).toHaveLength(4);
    expect(occurrences(data, workout)).toEqual(rows);
  });

  it("copies the customizations independently and skips archived sources and partners", () => {
    const { data, combo, upper, entry, a, b, custom } = withPartners();
    const copy = duplicateRoutine(data, combo);
    expect(Object.keys(data.combo_supersets)).toHaveLength(2);
    custom.rest_index = null;
    expect(restMember(routineBlocks(data, combo)[0])).toBeUndefined();
    expect(restMember(routineBlocks(data, copy)[0])?.exercise_id).toBe(
      b.exercise_id,
    );
    data.exercises[a.exercise_id].archived = true;
    expect(routineBlocks(data, copy)[0]).toHaveLength(2);
    data.exercises[b.exercise_id].archived = true;
    expect(routineBlocks(data, copy)[0]).toMatchObject([
      { superset_id: null, superset_rest: null },
    ]);
    data.exercises[a.exercise_id].archived = false;
    data.exercises[entry.exercise_id].archived = true;
    expect(routineBlocks(data, copy).map((rows) => rows.length)).toEqual([
      1, 1, 1, 1,
    ]);
    removeRoutine(data, combo);
    expect(Object.keys(data.combo_supersets)).toHaveLength(1);
    removeRoutine(data, upper);
    expect(data.combo_supersets).toEqual({});
    expect(data.exercises[a.exercise_id]).toBeDefined();
  });

  it("pauses an override while the foundation groups its source with another exercise", () => {
    const { data, combo, upper, entry } = withPartners();
    const other = entries(data, upper)[1];
    entry.superset_id = other.superset_id = ids();
    expect(routineBlocks(data, combo)[0].map((m) => m.exercise_id)).toEqual([
      entry.exercise_id,
      other.exercise_id,
    ]);
    entry.superset_id = other.superset_id = null;
    expect(routineBlocks(data, combo)[0]).toHaveLength(3);
  });

  it("drops pairings in every combo when a workout update removes their source", () => {
    const { s, data, combo, upper, entry } = withPartners();
    duplicateRoutine(data, combo);
    const workout = start(s, upper, Date.now());
    delete data.occurrences[occurrences(data, workout)[0].id];
    saveWorkoutRoutine(s, workout, { kind: "update", routineId: upper });
    expect(data.routine_entries[entry.id]).toBeUndefined();
    expect(data.combo_supersets).toEqual({});
  });

  it("resolves simultaneous edits as one choice and lets source deletion win over offline edits", () => {
    const { data, entry, custom } = withPartners();
    const base = structuredClone(data);
    const remote = structuredClone(data);
    custom.partner_ids.reverse();
    remote.combo_supersets[custom.id].rest_index = null;
    const merged = merge(base, data, remote);
    expect(merged.conflicts).toHaveLength(1);
    resolve(merged.data, merged.conflicts[0], "theirs");
    expect(merged.data.combo_supersets).toEqual(remote.combo_supersets);
    delete remote.routine_entries[entry.id];
    pruneComboSupersets(remote);
    for (const [a, b] of [
      [data, remote],
      [remote, data],
    ]) {
      const result = merge(base, a, b);
      expect(result.conflicts).toEqual([]);
      expect(result.data.combo_supersets).toEqual({});
    }
  });
});
