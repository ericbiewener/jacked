import { v5 } from "uuid";
import { comboPartBlocks, pruneComboSupersets } from "./combo-supersets";
import type { Database } from "./database.types";
import { machinesFor } from "./machines";
import { exerciseBlocks, restMember } from "./supersets";

type Tables = Database["public"]["Tables"];
export type Entity<T extends keyof Tables> = Omit<Tables[T]["Row"], "user_id">;
export type Exercise = Entity<"exercises">;
export type Routine = Entity<"routines">;
export type RoutinePart = Entity<"routine_parts">;
export type Entry = Entity<"routine_entries">;
export type Workout = Entity<"workouts">;
export type Occurrence = Entity<"occurrences">;
export type SetRecord = Entity<"completed_sets">;
export type Preferences = Entity<"settings">;
export type Unit = Preferences["unit"];
export const tables = [
  "exercises",
  "exercise_machines",
  "routines",
  "routine_parts",
  "combo_supersets",
  "schedule_days",
  "workouts",
  "routine_entries",
  "occurrences",
  "intervals",
  "completed_sets",
  "settings",
] as const;
export type Table = (typeof tables)[number];
export type Journal = { [K in Table]: Record<string, Entity<K>> };
export function emptyJournal(): Journal {
  return {
    exercises: {},
    exercise_machines: {},
    routines: {},
    routine_parts: {},
    combo_supersets: {},
    schedule_days: {},
    workouts: {},
    routine_entries: {},
    occurrences: {},
    intervals: {},
    completed_sets: {},
    settings: {},
  };
}
export type Page =
  | "Workout"
  | "PT"
  | "Routines"
  | "Exercises"
  | "Saved workouts"
  | "Settings";
export interface Draft {
  // An untouched field follows the suggested weight. Clearing it means zero.
  weight?: string;
  // Fallback for an added row when its source weight is no longer available.
  copiedWeightKg?: number;
  amount: string;
  stopwatchStartedAt?: number;
  unit: Unit;
  previous?: Pick<SetRecord, "weight_kg" | "amount">;
}
interface SetPlan {
  rows: Record<number, Draft>;
  history: Record<number, NonNullable<Draft["previous"]>>;
}
export interface Section extends SetPlan {
  machineId: string | null;
  otherMachines?: Record<string, SetPlan>;
  collapsed: boolean;
  supersetCollapsed?: boolean;
  hidden: boolean;
  tracking: Exercise["tracking"];
}
export interface PTEntry {
  date: string;
  occurrence: Occurrence;
}
export interface Device {
  page: Page;
  active: string | null;
  // Null keeps the overview open. Older journals have no selection.
  focusedOccurrence?: string | null;
  interval: string | null;
  sections: Record<string, Section>;
  pt?: Record<string, Section & { pt: PTEntry }>;
  ptReminder?: { enabled: boolean; time: string; lastShown?: number };
  timer: { set: string; end: number; alerted: boolean } | null;
}
export function runningRestTimer(
  timer: Device["timer"] | undefined,
  now: number,
) {
  return timer && !timer.alerted && timer.end > now ? timer : null;
}
export function emptyDevice(): Device {
  return {
    page: "Workout",
    active: null,
    interval: null,
    sections: {},
    timer: null,
  };
}
export interface SessionData {
  data: Journal;
  local: Device;
  owner: string;
}
export const getSection = (s: SessionData, id: string) =>
  s.local.sections[id] ?? s.local.pt?.[id];
export const ids = () => crypto.randomUUID();
export const ordered = <T extends { rank: number; id: string }>(rows: T[]) =>
  rows.sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id));
export const entries = (d: Journal, id: string) =>
  ordered(Object.values(d.routine_entries).filter((e) => e.routine_id === id));
export const routineParts = (d: Journal, id: string) =>
  ordered(Object.values(d.routine_parts).filter((p) => p.combo_id === id));

export function saveRoutineParts(
  d: Journal,
  id: string,
  initial: RoutinePart[],
  parts: RoutinePart[],
) {
  if (!d.routines[id]?.is_combo || !parts.length)
    throw Error("Choose at least one routine for your combo.");
  const current = routineParts(d, id);
  if (
    current.length !== initial.length ||
    current.some((part, i) => part.id !== initial[i].id)
  )
    throw Error("This combo changed. Reopen it to edit the current order.");
  for (const part of parts) {
    const source = d.routines[part.routine_id];
    if (!source || source.is_combo)
      throw Error("Choose an available regular routine.");
  }
  for (const part of initial) delete d.routine_parts[part.id];
  for (const [i, part] of parts.entries())
    d.routine_parts[part.id] = { ...part, combo_id: id, rank: i + 1 };
  pruneComboSupersets(d);
}

export function duplicateRoutine(d: Journal, routineId: string) {
  const routine = d.routines[routineId];
  if (!routine) throw Error("This routine was deleted.");
  const id = ids();
  d.routines[id] = { ...routine, id, name: `${routine.name} (copy)` };
  for (const part of routineParts(d, routineId)) {
    const key = ids();
    d.routine_parts[key] = { ...part, id: key, combo_id: id };
    for (const custom of Object.values(d.combo_supersets)) {
      if (custom.part_id !== part.id) continue;
      const copy = v5(custom.entry_id, key);
      d.combo_supersets[copy] = {
        ...custom,
        id: copy,
        part_id: key,
        partner_ids: [...custom.partner_ids],
      };
    }
  }
  for (const entry of entries(d, routineId)) {
    const key = ids();
    d.routine_entries[key] = {
      ...entry,
      id: key,
      routine_id: id,
      default_sets: null,
    };
  }
  return id;
}
export function removeRoutine(d: Journal, id: string) {
  for (const entry of entries(d, id)) delete d.routine_entries[entry.id];
  for (const part of Object.values(d.routine_parts))
    if (part.combo_id === id || part.routine_id === id)
      delete d.routine_parts[part.id];
  for (const plan of Object.values(d.schedule_days))
    if (plan.routine_id === id) delete d.schedule_days[plan.id];
  for (const w of Object.values(d.workouts))
    if (w.routine_id === id) w.routine_id = null;
  delete d.routines[id];
  pruneComboSupersets(d);
}
export const occurrences = (d: Journal, id: string) =>
  ordered(Object.values(d.occurrences).filter((e) => e.workout_id === id));
export const sets = (d: Journal, id: string) =>
  Object.values(d.completed_sets)
    .filter((s) => s.occurrence_id === id)
    .sort((a, b) => a.set_number - b.set_number);
export const setId = (occ: string, n: number) => v5(String(n), occ);
export const workoutTables = [
  "workouts",
  "intervals",
  "occurrences",
  "completed_sets",
] as const;
export type WorkoutRecords = Pick<Journal, (typeof workoutTables)[number]>;
export function workoutRecords(data: Journal, id: string): WorkoutRecords {
  const records: WorkoutRecords = {
    workouts: {},
    intervals: {},
    occurrences: {},
    completed_sets: {},
  };
  if (data.workouts[id]) records.workouts[id] = data.workouts[id];
  for (const interval of Object.values(data.intervals))
    if (interval.workout_id === id) records.intervals[interval.id] = interval;
  for (const occurrence of Object.values(data.occurrences))
    if (occurrence.workout_id === id)
      records.occurrences[occurrence.id] = occurrence;
  for (const set of Object.values(data.completed_sets))
    if (records.occurrences[set.occurrence_id])
      records.completed_sets[set.id] = set;
  return records;
}
export function removeWorkoutRecords(data: Journal, records: WorkoutRecords) {
  for (const table of workoutTables)
    for (const id of Object.keys(records[table])) delete data[table][id];
}
export const prefs = (s: SessionData): Preferences =>
  s.data.settings[s.owner] ?? {
    id: s.owner,
    unit: "lb",
    rest_seconds: 90,
    keep_awake: true,
  };
export const kilograms = (n: number, u: Unit) =>
  u === "kg" ? n : Number((n * 0.45359237).toPrecision(15));
export const displayWeight = (kg: number, u: Unit) =>
  Number((u === "kg" ? kg : kg / 0.45359237).toFixed(6)).toString();
export const validWeight = (s: string) =>
  /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(s.trim()) && Number.isFinite(Number(s));
export const whole = (s: string, min = 1) =>
  /^\d+$/.test(s.trim()) &&
  Number.isSafeInteger(Number(s)) &&
  Number(s) >= min &&
  Number(s) <= 2147483647;
export function elapsed(d: Journal, id: string, liveUntil?: number) {
  const intervals = Object.values(d.intervals)
    .filter((i) => i.workout_id === id)
    .sort((a, b) => a.started_at - b.started_at);
  let total = 0,
    end = 0;
  for (const i of intervals) {
    const stop = i.ended_at ?? liveUntil;
    if (stop === undefined) continue;
    total += Math.max(0, stop - Math.max(i.started_at, end));
    end = Math.max(stop, end);
  }
  return Math.floor(total / 1000);
}
export function previous(
  d: Journal,
  e: Exercise,
  start: number,
  machineId: string | null = null,
): SetRecord[] {
  const candidates = Object.values(d.occurrences)
    .filter(
      (o) =>
        o.exercise_id === e.id && d.workouts[o.workout_id]?.started_at < start,
    )
    .map((o) => ({
      o,
      start: d.workouts[o.workout_id].started_at,
      rows: sets(d, o.id).filter(
        (s) =>
          s.tracking === e.tracking && (s.machine_id ?? null) === machineId,
      ),
    }))
    .filter((p) => p.rows.length)
    .sort(
      (a, b) =>
        b.start - a.start ||
        Math.max(...b.rows.map((s) => s.completed_at)) -
          Math.max(...a.rows.map((s) => s.completed_at)) ||
        b.o.id.localeCompare(a.o.id),
    );
  return candidates[0]?.rows ?? [];
}
export function section(
  s: SessionData,
  o: Occurrence,
  collapsed = false,
  start = s.data.workouts[o.workout_id].started_at,
): Section {
  const e = s.data.exercises[o.exercise_id];
  const options = machinesFor(s.data, e.id);
  const recorded = options.length
    ? sets(s.data, o.id).at(-1)?.machine_id
    : null;
  const machineId =
    options.find((m) => m.id === recorded)?.id ?? options[0]?.id ?? null;
  return {
    ...setPlan(s, e, start, machineId),
    machineId,
    hidden: false,
    collapsed,
    tracking: e.tracking,
  };
}
function setPlan(
  s: SessionData,
  e: Exercise,
  start: number,
  machineId: string | null,
): SetPlan {
  const history = previous(s.data, e, start, machineId);
  const count = history.at(-1)?.set_number ?? 1;
  const rows: Section["rows"] = {};
  for (let n = 1; n <= count; n++) {
    const prior = history.find((r) => r.set_number === n);
    rows[n] = {
      amount: "",
      unit: prefs(s).unit,
      ...(prior
        ? { previous: { weight_kg: prior.weight_kg, amount: prior.amount } }
        : {}),
    };
  }
  return {
    rows,
    history: Object.fromEntries(
      history.map((r) => [
        r.set_number,
        { weight_kg: r.weight_kg, amount: r.amount },
      ]),
    ),
  };
}
export function selectMachine(
  s: SessionData,
  o: Occurrence,
  machineId: string | null,
) {
  const view = getSection(s, o.id);
  if (!view || view.machineId === machineId) return;
  const exercise = s.data.exercises[o.exercise_id];
  const options = machinesFor(s.data, exercise.id);
  if (
    options.length
      ? !options.some((m) => m.id === machineId)
      : machineId !== null
  )
    throw Error("This machine is no longer available.");

  // Keep unfinished inputs and the original history snapshot for each machine.
  view.otherMachines ??= {};
  const plans = view.otherMachines;
  plans[view.machineId ?? ""] = { rows: view.rows, history: view.history };
  const plan =
    plans[machineId ?? ""] ??
    setPlan(
      s,
      { ...exercise, tracking: view.tracking },
      s.data.workouts[o.workout_id]?.started_at ?? Date.now(),
      machineId,
    );
  // Switching after logging a set should leave the next open row editable
  // even when the new machine's history ends before that row.
  const current = Object.keys(view.rows)
    .map(Number)
    .find((n) => !s.data.completed_sets[setId(o.id, n)]);
  if (current && current > 1 && sets(s.data, o.id).length)
    plan.rows[current] ??= {
      unit: prefs(s).unit,
      amount: "",
      previous: plan.history?.[current],
    };
  delete plans[machineId ?? ""];
  Object.assign(view, plan, { machineId });
}

// Exercise edits and sync can change the options while a workout or PT is open.
export function refreshMachines(s: SessionData) {
  for (const [id, view] of Object.entries({
    ...s.local.sections,
    ...s.local.pt,
  })) {
    const o = s.local.pt?.[id]?.pt.occurrence ?? s.data.occurrences[id];
    if (!o) continue;
    const options = machinesFor(s.data, o.exercise_id);
    if (!options.some((m) => m.id === view.machineId))
      selectMachine(s, o, options[0]?.id ?? null);
  }
}

export function matchesPlan(record: SetRecord, view: Section) {
  return (
    record.tracking === view.tracking &&
    (record.machine_id ?? null) === view.machineId
  );
}

export function setPlans(view: Section) {
  return [view, ...Object.values(view.otherMachines ?? {})];
}
export function finishWorkout(s: SessionData, now: number) {
  const i = s.local.interval && s.data.intervals[s.local.interval];
  if (i && i.ended_at === null) i.ended_at = Math.max(i.started_at, now);
  Object.assign(s.local, {
    active: null,
    focusedOccurrence: undefined,
    interval: null,
    sections: {},
    timer: null,
  });
}
export function resume(s: SessionData, id: string, now: number) {
  if (!s.data.workouts[id]) throw Error("This workout is unavailable.");
  const order = occurrences(s.data, id);
  if (s.local.active !== id) {
    finishWorkout(s, now);
    s.local.focusedOccurrence = order[0]?.id;
    const interval = ids();
    s.data.intervals[interval] = {
      id: interval,
      workout_id: id,
      started_at: now,
      ended_at: null,
    };
    Object.assign(s.local, { active: id, interval, page: "Workout" });
  }
  for (const o of order) {
    s.local.sections[o.id] ??= section(s, o);
    s.local.sections[o.id].hidden = false;
  }
  s.local.page = "Workout";
}
export function append(
  s: SessionData,
  e: Exercise,
  quick: boolean,
  now: number,
  id: string = ids(),
) {
  if (!s.local.active || e.archived)
    throw Error("Choose an available exercise during a workout.");
  const order = occurrences(s.data, s.local.active);
  const o: Occurrence = {
    id,
    workout_id: s.local.active,
    exercise_id: e.id,
    superset_id: null,
    superset_rest: null,
    rank: (order.at(-1)?.rank ?? 0) + 1,
    default_sets: null,
  };
  s.data.occurrences[id] = o;
  if (!order.length) s.local.focusedOccurrence = id;
  s.local.sections[id] = section(s, o, !quick && order.length > 0);
  if (quick) s.data.exercises[e.id].quick_added_at = now;
  return id;
}
export function routineBlocks(d: Journal, routine: string) {
  if (!d.routines[routine]?.is_combo)
    return exerciseBlocks(
      entries(d, routine).filter(
        (entry) => !d.exercises[entry.exercise_id].archived,
      ),
    );
  return routineParts(d, routine).flatMap((part) =>
    comboPartBlocks(d, part, entries(d, part.routine_id)),
  );
}
export function start(s: SessionData, routine: string | null, now: number) {
  if (routine && !s.data.routines[routine])
    throw Error("This routine was deleted.");
  const id = ids();
  s.data.workouts[id] = {
    id,
    name: routine ? s.data.routines[routine].name : "Freestyle workout",
    routine_id: routine,
    pt_date: null,
    started_at: now,
  };
  resume(s, id, now);
  for (const entry of routine ? routineBlocks(s.data, routine).flat() : []) {
    const occ = append(
      s,
      s.data.exercises[entry.exercise_id],
      false,
      now,
      v5(entry.id, id),
    );
    s.data.occurrences[occ].superset_id = entry.superset_id ?? null;
    s.data.occurrences[occ].superset_rest = entry.superset_rest ?? null;
  }
  return id;
}
export function suggestedWeightKg(
  s: SessionData,
  occ: string,
  n: number,
  row: Draft,
) {
  const view = getSection(s, occ);
  let copied = row.copiedWeightKg;
  for (let prior = n - 1; prior > 0; prior--) {
    const record = s.data.completed_sets[setId(occ, prior)];
    if (record) {
      if (matchesPlan(record, view)) return record.weight_kg;
      continue;
    }
    const draft = view.rows[prior];
    if (!draft) continue;
    if (draft.weight !== undefined && !draft.weight.trim()) return 0;
    if (draft.weight && validWeight(draft.weight))
      return kilograms(Number(draft.weight), draft.unit);
    copied ??= draft.copiedWeightKg;
  }
  // The history snapshot's integer keys enumerate in set-number order.
  return (
    copied ??
    Object.values(view.history ?? {}).at(-1)?.weight_kg ??
    row.previous?.weight_kg
  );
}
function draftWeightKg(
  s: SessionData,
  occ: string,
  n: number,
  row: Draft,
  fallback?: number,
) {
  if (row.weight === undefined)
    return suggestedWeightKg(s, occ, n, row) ?? fallback;
  if (!row.weight.trim()) return 0;
  if (validWeight(row.weight)) return kilograms(Number(row.weight), row.unit);
}
export function addSetRow(s: SessionData, occ: string, setNumber?: number) {
  const view = getSection(s, occ);
  if (!view) return;
  const lastRecord = sets(s.data, occ).at(-1);
  const lastNumber = Math.max(
    lastRecord?.set_number ?? 0,
    ...Object.keys(view.rows).map(Number),
  );
  const draft = view.rows[lastNumber];
  const weightKg =
    lastRecord?.set_number === lastNumber
      ? matchesPlan(lastRecord, view)
        ? lastRecord.weight_kg
        : undefined
      : draft && draftWeightKg(s, occ, lastNumber, draft);
  const unit = prefs(s).unit;
  const n = setNumber ?? lastNumber + 1;
  view.rows[n] = {
    copiedWeightKg: weightKg,
    unit,
    amount: "",
    previous: view.history?.[n],
  };
}

export function supersetRounds(s: SessionData, members: Occurrence[]) {
  const visible = members.filter(
    (o) => s.local.sections[o.id] && !s.local.sections[o.id].hidden,
  );
  const completed = visible.map(
    (o) => new Set(sets(s.data, o.id).map((r) => r.set_number)),
  );
  const last = Math.max(
    1,
    ...completed.flatMap((rounds) => [...rounds]),
    ...visible.flatMap((o) =>
      Object.keys(s.local.sections[o.id].rows).map(Number),
    ),
  );
  return { visible, completed, last };
}
export interface Completion {
  record: SetRecord;
  deadline: number | null;
  pt?: PTEntry;
}
export function prepareCompletion(
  s: SessionData,
  occ: string,
  n: number,
  manual: boolean,
  now: number,
  input?: Draft,
): Completion | undefined {
  const pt = s.local.pt?.[occ]?.pt,
    o = pt?.occurrence ?? s.data.occurrences[occ],
    view = getSection(s, occ),
    row = input ?? view?.rows[n],
    id = setId(occ, n);
  if (
    !o ||
    (!pt && o.workout_id !== s.local.active) ||
    !view ||
    !row ||
    view.rows[n]?.stopwatchStartedAt != null ||
    s.data.completed_sets[id]
  )
    return;
  if (!manual && !row.amount.trim()) return;
  const weight = draftWeightKg(s, occ, n, row, 0);
  const amount = row.amount.trim()
    ? whole(row.amount)
      ? Number(row.amount)
      : null
    : row.previous?.amount;
  if (weight == null || amount == null) {
    if (manual)
      throw Error(
        weight == null
          ? "Enter a weight of zero or greater."
          : "Enter a positive whole number for reps or seconds.",
      );
    return;
  }
  const record: SetRecord = {
    id,
    occurrence_id: occ,
    machine_id: view.machineId,
    set_number: n,
    tracking: view.tracking,
    weight_kg: weight,
    amount,
    completed_at: now,
  };
  if (pt) return { record, deadline: null, pt };
  const seconds =
    s.data.exercises[o.exercise_id].rest_seconds ?? prefs(s).rest_seconds;
  const group = o.superset_id
    ? occurrences(s.data, o.workout_id).filter(
        (member) => member.superset_id === o.superset_id,
      )
    : [];
  const startRest = group.length < 2 || restMember(group)?.id === occ;
  return {
    record,
    deadline: startRest ? now + seconds * 1000 : null,
  };
}
export function applyCompletion(s: SessionData, event: Completion) {
  const { record, deadline, pt } = event;
  if (s.data.completed_sets[record.id]) return;
  // Create the daily PT history only on the first recorded set, including receipt replay.
  if (pt) {
    const o = pt.occurrence;
    s.data.workouts[o.workout_id] ??= {
      id: o.workout_id,
      name: "Physical therapy",
      routine_id: null,
      pt_date: pt.date,
      started_at: record.completed_at,
    };
    s.data.occurrences[o.id] ??= o;
  }
  const occurrence = s.data.occurrences[record.occurrence_id];
  if (!occurrence) return;
  s.data.completed_sets[record.id] = record;
  if (deadline !== null && s.local.active === occurrence.workout_id)
    s.local.timer = { set: record.id, end: deadline, alerted: false };
}
export function complete(
  s: SessionData,
  occ: string,
  n: number,
  manual: boolean,
  now: number,
) {
  const event = prepareCompletion(s, occ, n, manual, now);
  if (event) applyCompletion(s, event);
}
export function undo(s: SessionData, id: string) {
  const rec = s.data.completed_sets[id];
  if (!rec) return;
  const view = getSection(s, rec.occurrence_id);
  if (view) {
    const o = s.data.occurrences[rec.occurrence_id];
    if (rec.machine_id && !s.data.exercise_machines[rec.machine_id].archived)
      selectMachine(s, o, rec.machine_id);
    const unit = prefs(s).unit;
    view.rows[rec.set_number] =
      (rec.machine_id ?? null) === view.machineId
        ? {
            weight: displayWeight(rec.weight_kg, unit),
            amount: view.tracking === rec.tracking ? String(rec.amount) : "",
            unit,
          }
        : { amount: "", unit, previous: view.history?.[rec.set_number] };
  }
  delete s.data.completed_sets[id];
  if (s.local.timer?.set === id) s.local.timer = null;
}
export function move<T extends { rank: number; id: string }>(
  list: T[],
  id: string,
  by: number,
) {
  const from = list.findIndex((e) => e.id === id),
    to = from + by;
  if (from < 0 || to < 0 || to >= list.length) return;
  list.splice(to, 0, list.splice(from, 1)[0]);
  list.forEach((r, i) => {
    r.rank = i + 1;
  });
}
export function convertDrafts(s: SessionData, unit: Unit) {
  for (const v of Object.values({ ...s.local.sections, ...s.local.pt }).flatMap(
    setPlans,
  ))
    for (const row of Object.values(v.rows)) {
      if (row.unit !== unit && row.weight && validWeight(row.weight))
        row.weight = displayWeight(
          kilograms(Number(row.weight), row.unit),
          unit,
        );
      row.unit = unit;
    }
}
export function changeUnit(s: SessionData, unit: Unit) {
  convertDrafts(s, unit);
  s.data.settings[s.owner] = { ...prefs(s), unit };
}
export const newExercise = (name: string): Exercise => ({
  id: ids(),
  name,
  subtitle: null,
  muscle_groups: null,
  pt_weekdays: null,
  tracking: "reps",
  notes: "",
  demo_url: "",
  image_path: "",
  rest_seconds: null,
  quick_added_at: null,
  archived: false,
});
