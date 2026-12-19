import { backend } from "./backend";
import { accessCache } from "./cache";
import type { Json } from "./database.types";
import { seedDemo } from "./demo";
import {
  type Conflict,
  diff,
  includesConflict,
  merge,
  validComboConflict,
} from "./merge";
import {
  applyCompletion,
  type Completion,
  convertDrafts,
  type Draft,
  emptyDevice,
  emptyJournal,
  finishWorkout,
  type Journal,
  occurrences,
  prefs,
  prepareCompletion,
  refreshMachines,
  removeWorkoutRecords,
  type SessionData,
  section,
  workoutRecords,
} from "./model";

export interface Snapshot extends SessionData {
  cacheVersion?: 2;
  base: Journal;
  revision: number;
  conflicts: Conflict[];
}
export function deleteWorkout(s: Snapshot, id: string) {
  const records = workoutRecords(s.data, id);
  if (s.conflicts.length) {
    const base = workoutRecords(s.base, id);
    s.conflicts = s.conflicts.filter(
      (c) => !includesConflict(records, c) && !includesConflict(base, c),
    );
  }
  removeWorkoutRecords(s.data, records);
}
function removeLegacyRestPreferences(journal: Journal) {
  for (const table of ["routine_entries", "occurrences"] as const)
    for (const row of Object.values(journal[table]))
      if ("ignore_rest_timer" in row) delete row.ignore_rest_timer;
}
function upgradeRoutines(journal: Journal) {
  journal.combo_supersets ??= {};
  if (journal.routine_parts) return;
  journal.routine_parts = {};
  for (const routine of Object.values(journal.routines))
    routine.is_combo ??= false;
}
function upgradeJournal(s: Snapshot | undefined) {
  if (s) {
    for (const journal of [s.data, s.base]) {
      if (journal.exercise_machines) continue;
      journal.exercise_machines = {};
      for (const record of Object.values(journal.completed_sets))
        record.machine_id ??= null;
    }
    for (const view of Object.values({ ...s.local.sections, ...s.local.pt }))
      view.machineId ??= null;
    upgradeRoutines(s.data);
    upgradeRoutines(s.base);
    s.data.schedule_days ??= {};
    s.base.schedule_days ??= {};
    if (!s.cacheVersion) {
      for (const view of Object.values(s.local.sections))
        for (const row of Object.values(view.rows))
          if (row.weight === "") delete row.weight;
      removeLegacyRestPreferences(s.data);
      removeLegacyRestPreferences(s.base);
      s.conflicts = s.conflicts.filter((c) => {
        if (c.table !== "routine_entries" && c.table !== "occurrences")
          return true;
        if (c.field === "ignore_rest_timer") return false;
        for (const row of [c.mine, c.theirs])
          if (row && typeof row === "object") delete row.ignore_rest_timer;
        return true;
      });
      s.cacheVersion = 2;
    }
  }
  return s;
}
const readJournal = (owner: string) =>
  accessCache("journals", "readonly", async (tx) =>
    upgradeJournal(await tx.store.get(owner)),
  );
function writeJournal(
  owner: string,
  change: (current: Snapshot | undefined) => Snapshot,
) {
  return accessCache("journals", "readwrite", async (tx) => {
    const next = change(upgradeJournal(await tx.store.get(owner)));
    const write = tx.store.put(next, owner);
    tx.commit?.();
    await write;
    return next;
  });
}
const readImage = (path: string) =>
  accessCache("images", "readonly", (tx) => tx.store.get(path));
export const saveImage = (path: string, blob: Blob) =>
  accessCache("images", "readwrite", (tx) => {
    const write = tx.store.put(blob, path);
    tx.commit?.();
    return write;
  });
export async function imageBlob(owner: string, path: string) {
  if (!path.startsWith(`${owner}/`)) return;
  const local = await readImage(path);
  if (local || !backend) return local;
  const { data, error } = await backend.storage
    .from("exercise-images")
    .download(path);
  if (error) throw error;
  await saveImage(path, data);
  return data;
}
export class JournalStore {
  snapshot: Snapshot | null = null;
  message = "";
  busy = false;
  refreshed = false;
  private listeners = new Set<() => void>();
  private channel: BroadcastChannel | null = null;
  private timer?: ReturnType<typeof setTimeout>;
  private closed = false;
  constructor(
    readonly owner: string,
    readonly demo: boolean,
  ) {}
  listen = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  notify = () => {
    for (const fn of this.listeners) fn();
  };
  private get receiptPrefix() {
    return `jacked.set.${this.owner}.`;
  }
  async recordSet(occ: string, n: number, manual: boolean, draft: Draft) {
    if (!this.snapshot || this.closed) return;
    const event = prepareCompletion(
      this.snapshot,
      occ,
      n,
      manual,
      Date.now(),
      draft,
    );
    if (!event) return;
    // A tap can be followed immediately by page teardown, before IndexedDB commits.
    const key = this.receiptPrefix + event.record.id;
    const receipt = localStorage.getItem(key) ?? JSON.stringify(event);
    localStorage.setItem(key, receipt);
    await this.update((s) =>
      applyCompletion(s, JSON.parse(receipt) as Completion),
    );
    localStorage.removeItem(key);
  }
  async open() {
    const receipts = Object.keys(localStorage)
      .filter((k) => k.startsWith(this.receiptPrefix))
      .map((k) => ({
        key: k,
        event: JSON.parse(
          localStorage.getItem(k) ?? "null",
        ) as Completion | null,
      }))
      .filter((r) => r.event)
      .sort(
        (a, b) =>
          (a.event?.record.completed_at ?? 0) -
          (b.event?.record.completed_at ?? 0),
      );
    const cached = receipts.length ? undefined : await readJournal(this.owner);
    const s =
      cached ??
      (await writeJournal(this.owner, (current) => {
        const journal = current ?? {
          owner: this.owner,
          cacheVersion: 2,
          base: emptyJournal(),
          data: emptyJournal(),
          local: emptyDevice(),
          revision: 0,
          conflicts: [],
        };
        if (!current && this.demo) seedDemo(journal);
        for (const r of receipts)
          if (r.event) applyCompletion(journal, r.event);
        return journal;
      }));
    for (const r of receipts) localStorage.removeItem(r.key);
    if (this.closed) return;
    this.snapshot = s;
    if ("BroadcastChannel" in window) {
      this.channel = new BroadcastChannel(`jacked-${this.owner}`);
      this.channel.onmessage = async () => {
        try {
          this.snapshot = (await readJournal(this.owner)) ?? this.snapshot;
        } catch (err) {
          this.message = (err as Error).message;
        }
        this.notify();
      };
    }
    this.notify();
    this.schedule(0);
  }
  close() {
    this.closed = true;
    clearTimeout(this.timer);
    this.channel?.close();
  }
  async update(action: (s: Snapshot) => void, sync = true) {
    if (this.closed) return;
    const s = await writeJournal(this.owner, (current) => {
      if (!current) throw Error("The local journal is unavailable.");
      action(current);
      if (current.conflicts.length)
        current.conflicts = current.conflicts.filter((c) =>
          validComboConflict(current.data, c),
        );
      if (current.local.active && !current.data.workouts[current.local.active])
        finishWorkout(current, Date.now());
      return current;
    });
    if (this.closed) return;
    this.snapshot = s;
    this.channel?.postMessage("update");
    this.notify();
    if (sync) this.schedule(180);
  }
  schedule(delay = 0) {
    if (this.demo || !backend || this.closed) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.sync(), delay);
  }
  async sync() {
    if (this.busy || this.closed || !backend || this.demo || !navigator.onLine)
      return;
    this.busy = true;
    this.message = "";
    this.notify();
    try {
      const work = async () => {
        if (!backend || this.closed) return;
        const {
          data: { session },
        } = await backend.auth.getSession();
        if (session?.user.id !== this.owner)
          throw Error("Sign in again to sync this journal.");
        if (this.snapshot?.conflicts.length) return;
        const { data: payload, error } = await backend.rpc("read_journal");
        if (error) throw error;
        if (this.closed) return;
        const remote = payload as unknown as {
          revision: number;
          owner: string;
          data: Journal;
        };
        if (remote.owner !== this.owner)
          throw Error("Sign in with the journal owner account.");
        // The phone can receive a new APK before the server migration is deployed.
        const supportsSchedule = remote.data.schedule_days !== undefined;
        const supportsMachines = remote.data.exercise_machines !== undefined;
        const supportsCombos = remote.data.routine_parts !== undefined;
        const supportsComboSupersets =
          remote.data.combo_supersets !== undefined;
        upgradeRoutines(remote.data);
        removeLegacyRestPreferences(remote.data);
        await this.update((s) => {
          if (s.conflicts.length || s.revision > remote.revision) return;
          remote.data.schedule_days ??= s.base.schedule_days;
          remote.data.exercise_machines ??= s.base.exercise_machines;
          if (!supportsComboSupersets)
            remote.data.combo_supersets = s.base.combo_supersets;
          const merged = merge(s.base, s.data, remote.data);
          Object.assign(s, {
            base: remote.data,
            data: merged.data,
            revision: remote.revision,
            conflicts: merged.conflicts,
          });
          convertDrafts(s, prefs(s).unit);
          if (s.local.active)
            for (const o of occurrences(s.data, s.local.active))
              s.local.sections[o.id] ??= section(s, o);
          refreshMachines(s);
        }, false);
        this.refreshed = true;
        const s = this.snapshot;
        if (!s || s.conflicts.length || this.closed) return;
        const { changes } = diff(s.base, s.data);
        if (
          !supportsMachines &&
          (changes.exercise_machines ||
            changes.completed_sets?.put.some((r) => r.machine_id != null))
        ) {
          this.message =
            "Changes are saved on this device. Machines will sync after the server update.";
          return;
        }
        if (!supportsComboSupersets && changes.combo_supersets) {
          this.message =
            "Changes are saved on this device. Combo supersets will sync after the server update.";
          return;
        }
        if (
          !supportsCombos &&
          (changes.routine_parts ||
            changes.routines?.put.some((r) => r.is_combo))
        ) {
          this.message =
            "Changes are saved on this device. Combo routines will sync after the server update.";
          return;
        }
        // Older write_journal versions silently discard unknown columns.
        const exerciseTable = backend.from("exercises");
        const supportsColumn = async (
          column: "pt_weekdays" | "muscle_groups",
        ) => {
          const exercise = Object.values(s.base.exercises)[0];
          if (exercise) return column in exercise;
          const result = await exerciseTable.select(column, { head: true });
          return !result.error;
        };
        if (
          changes.exercises?.put.some((e) => e.muscle_groups != null) &&
          !(await supportsColumn("muscle_groups"))
        ) {
          this.message =
            "Changes are saved on this device. Muscle groups will sync after the server update.";
          return;
        }
        if (
          (changes.exercises?.put.some((e) => e.pt_weekdays != null) ||
            changes.workouts?.put.some((w) => w.pt_date != null)) &&
          !(await supportsColumn("pt_weekdays"))
        ) {
          this.message =
            "Changes are saved on this device. PT will sync after the server update.";
          return;
        }
        if (!supportsSchedule && changes.schedule_days) {
          delete changes.schedule_days;
          this.message =
            "Your schedule is saved on this device. It will sync after the server update.";
        }
        if (!Object.keys(changes).length) return;
        for (const ex of changes.exercises?.put ?? []) {
          const path = String(ex.image_path ?? "");
          if (!path || s.base.exercises[ex.id]?.image_path === path) continue;
          const blob = await readImage(path);
          if (blob) {
            const { error } = await backend.storage
              .from("exercise-images")
              .upload(path, blob, { upsert: false });
            if (error && !["409", "400"].includes(String(error.statusCode)))
              throw error;
            if (error) {
              const check = await backend.storage
                .from("exercise-images")
                .download(path);
              if (check.error) throw error;
            }
          }
        }
        if (this.closed) return;
        const reply = await backend.rpc("write_journal", {
          expected_owner: this.owner,
          expected_revision: s.revision,
          changes: changes as Json,
        });
        if (reply.error) throw reply.error;
        if (reply.data === -1) {
          this.schedule(40);
          return;
        }
        await this.update((fresh) => {
          fresh.base = supportsSchedule
            ? s.data
            : { ...s.data, schedule_days: s.base.schedule_days };
          fresh.revision = reply.data;
        }, false);
        if (this.snapshot && diff(this.snapshot.base, this.snapshot.data).count)
          this.schedule(50);
      };
      if (navigator.locks)
        await navigator.locks.request(`jacked-sync-${this.owner}`, work);
      else await work();
    } catch (err) {
      this.message =
        (err as Error).message ||
        "Sync failed. Your changes are saved on this device.";
    } finally {
      this.busy = false;
      this.notify();
    }
  }
}
