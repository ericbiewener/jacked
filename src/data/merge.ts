import {
  type ComboSuperset,
  hasComboSource,
  pruneComboSupersets,
} from "./combo-supersets";
import {
  type Journal,
  type RoutinePart,
  removeRoutine,
  removeWorkoutRecords,
  routineParts,
  type Table,
  tables,
  type WorkoutRecords,
  workoutRecords,
  workoutTables,
} from "./model";
import { mergeMuscleGroups } from "./muscle-groups";

type Value = string | number | boolean | null;
type Row = { id: string } & Record<string, Value | string[]>;
type Collection = Record<string, Row>;
export type Conflict = {
  table: Table;
  id: string;
  field: string | null;
  mine: Row | Value;
  theirs: Row | Value;
};
export function includesConflict(records: WorkoutRecords, conflict: Conflict) {
  return workoutTables.some(
    (table) => table === conflict.table && !!records[table][conflict.id],
  );
}
const collection = (data: Journal, table: Table): Collection =>
  data[table] as Collection;
const missingRoutine = (data: Journal, part: RoutinePart) =>
  !data.routines[part.combo_id] || !data.routines[part.routine_id];
export const equal = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  const x = a as Record<string, unknown>,
    y = b as Record<string, unknown>;
  return (
    Object.keys(x).length === Object.keys(y).length &&
    Object.keys(x).every((k) => equal(x[k], y[k]))
  );
};
export function diff(base: Journal, local: Journal) {
  const changes: Partial<Record<Table, { put: Row[]; remove: string[] }>> = {};
  let count = 0;
  for (const t of tables) {
    const before = collection(base, t),
      after = collection(local, t);
    const put = Object.values(after).filter(
      (row) => !equal(before[row.id], row),
    );
    const remove = Object.keys(before).filter((id) => !after[id]);
    if (put.length || remove.length) {
      changes[t] = { put, remove };
      count += put.length + remove.length;
    }
  }
  return { changes, count };
}
export function merge(base: Journal, local: Journal, server: Journal) {
  const data = structuredClone(server);
  let conflicts: Conflict[] = [];
  for (const table of tables) {
    const b = collection(base, table),
      l = collection(local, table),
      r = collection(server, table),
      merged = collection(data, table);
    for (const id of new Set([...Object.keys(b), ...Object.keys(l)])) {
      if (equal(b[id], l[id]) || equal(l[id], r[id])) continue;
      if (equal(b[id], r[id])) {
        if (l[id]) merged[id] = structuredClone(l[id]);
        else delete merged[id];
        continue;
      }
      // Offline devices can log different PT exercises first on the same day.
      if (
        table === "workouts" &&
        !b[id] &&
        l[id]?.pt_date &&
        l[id].pt_date === r[id]?.pt_date
      ) {
        merged[id].started_at = Math.min(
          Number(l[id].started_at),
          Number(r[id].started_at),
        );
        continue;
      }
      // A superset's rest position only makes sense with the same member order.
      if (
        !l[id] ||
        !r[id] ||
        !b[id] ||
        table === "schedule_days" ||
        table === "combo_supersets"
      ) {
        conflicts.push({
          table,
          id,
          field: null,
          mine: l[id] ?? null,
          theirs: r[id] ?? null,
        });
        if (l[id]) merged[id] = structuredClone(l[id]);
        else delete merged[id];
        continue;
      }
      for (const key of Object.keys(l[id])) {
        // Snapshots cached before a nullable column was added omit that field.
        const mine = l[id][key],
          theirs = r[id][key] ?? null,
          old = b[id][key] ?? null;
        if (mine === old || mine === theirs) continue;
        if (key === "muscle_groups") {
          merged[id][key] = mergeMuscleGroups(
            Number(old),
            Number(mine),
            Number(theirs),
          );
          continue;
        }
        if (key === "quick_added_at") {
          merged[id][key] = Math.max(Number(mine), Number(theirs));
          continue;
        }
        if (theirs !== old)
          conflicts.push({
            table,
            id,
            field: key,
            mine: mine as Value,
            theirs: theirs as Value,
          });
        merged[id][key] = mine;
      }
    }
  }
  // A deletion racing a new set, edit, or resume needs one decision for the entire session.
  for (const id of Object.keys(base.workouts)) {
    if (Boolean(local.workouts[id]) === Boolean(server.workouts[id])) continue;
    const original = workoutRecords(base, id);
    const surviving = workoutRecords(local.workouts[id] ? local : server, id);
    if (equal(original, surviving)) continue;
    for (const table of workoutTables)
      Object.assign(data[table], structuredClone(surviving[table]));
    conflicts = conflicts.filter(
      (c) => !includesConflict(original, c) && !includesConflict(surviving, c),
    );
    conflicts.push({
      table: "workouts",
      id,
      field: null,
      mine: local.workouts[id] ?? null,
      theirs: server.workouts[id] ?? null,
    });
  }
  // Keep the full link order available when choosing between an edited combo
  // and a deletion that removed all of its parts on the other device.
  for (const { id, is_combo } of Object.values(base.routines)) {
    if (!is_combo || !!local.routines[id] === !!server.routines[id]) continue;
    const surviving = local.routines[id] ? local : server;
    const parts = routineParts(surviving, id);
    if (
      equal(base.routines[id], surviving.routines[id]) &&
      equal(routineParts(base, id), parts)
    )
      continue;
    data.routines[id] = structuredClone(surviving.routines[id]);
    for (const part of parts)
      data.routine_parts[part.id] = structuredClone(part);
    for (const custom of Object.values(surviving.combo_supersets))
      if (surviving.routine_parts[custom.part_id]?.combo_id === id)
        data.combo_supersets[custom.id] = structuredClone(custom);
    conflicts = conflicts.filter(
      (c) =>
        !(c.table === "routines" && c.id === id) &&
        !(
          c.table === "combo_supersets" &&
          surviving.routine_parts[data.combo_supersets[c.id]?.part_id]
            ?.combo_id === id
        ) &&
        !(
          c.table === "routine_parts" &&
          base.routine_parts[c.id]?.combo_id === id
        ),
    );
    conflicts.push({
      table: "routines",
      id,
      field: null,
      mine: local.routines[id] ?? null,
      theirs: server.routines[id] ?? null,
    });
  }
  // A workout started offline survives deletion of its originating template.
  for (const workout of Object.values(data.workouts)) {
    if (workout.routine_id && !data.routines[workout.routine_id])
      workout.routine_id = null;
  }
  // Removing an empty occurrence on one device cannot delete a set logged on another.
  for (const set of Object.values(data.completed_sets)) {
    const id = set.occurrence_id;
    if (!data.occurrences[id])
      data.occurrences[id] = structuredClone(
        local.occurrences[id] ?? server.occurrences[id] ?? base.occurrences[id],
      );
  }
  for (const entry of Object.values(data.routine_entries)) {
    if (!data.routines[entry.routine_id]) {
      const routine =
        local.routines[entry.routine_id] ?? server.routines[entry.routine_id];
      if (routine) {
        if (
          !conflicts.some((c) => c.table === "routines" && c.id === routine.id)
        )
          conflicts.push({
            table: "routines",
            id: routine.id,
            field: null,
            mine: local.routines[routine.id] ?? null,
            theirs: server.routines[routine.id] ?? null,
          });
        data.routines[routine.id] = structuredClone(routine);
      }
    }
  }
  // A routine can disappear while another device links or schedules it offline.
  for (const part of Object.values(data.routine_parts))
    if (missingRoutine(data, part)) delete data.routine_parts[part.id];
  pruneComboSupersets(data);
  conflicts = conflicts.filter((c) => {
    if (c.table === "combo_supersets") return validComboConflict(data, c);
    if (c.table !== "routine_parts") return true;
    const part = local.routine_parts[c.id] ?? server.routine_parts[c.id];
    return !missingRoutine(data, part);
  });
  for (const plan of Object.values(data.schedule_days))
    if (!data.routines[plan.routine_id]) delete data.schedule_days[plan.id];
  return { data, conflicts };
}
export function validComboConflict(data: Journal, c: Conflict) {
  return (
    c.table !== "combo_supersets" ||
    hasComboSource(data, (c.mine ?? c.theirs) as ComboSuperset)
  );
}
export function resolve(data: Journal, c: Conflict, side: "mine" | "theirs") {
  const rows = collection(data, c.table),
    val = c[side];
  if (
    c.table === "workouts" &&
    !c.field &&
    (c.mine === null || c.theirs === null)
  ) {
    if (val === null) removeWorkoutRecords(data, workoutRecords(data, c.id));
    return;
  }
  if (c.field && rows[c.id]) rows[c.id][c.field] = val as Value;
  else if (!c.field) {
    if (val === null) {
      if (
        c.table === "occurrences" &&
        Object.values(data.completed_sets).some(
          (set) => set.occurrence_id === c.id,
        )
      )
        return;
      if (c.table === "routines") removeRoutine(data, c.id);
      else delete rows[c.id];
    } else rows[c.id] = structuredClone(val as Row);
  }
  if (c.table === "schedule_days") {
    const plan = data.schedule_days[c.id];
    if (plan && !data.routines[plan.routine_id])
      delete data.schedule_days[c.id];
  }
  if (c.table === "routine_parts") {
    const part = data.routine_parts[c.id];
    if (part && missingRoutine(data, part)) delete data.routine_parts[c.id];
  }
  if (
    c.table === "routine_parts" ||
    c.table === "routine_entries" ||
    c.table === "combo_supersets"
  )
    pruneComboSupersets(data);
}
