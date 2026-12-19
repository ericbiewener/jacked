import type { Entity, Journal } from "./model";

export type Machine = Entity<"exercise_machines">;
export type MachineOption = Pick<Machine, "id" | "name">;

export function machinesFor(
  d: Journal,
  exerciseId: string,
  includeArchived = false,
) {
  return Object.values(d.exercise_machines)
    .filter(
      (m) => m.exercise_id === exerciseId && (includeArchived || !m.archived),
    )
    .sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id));
}

export function machineName(d: Journal, id: string | null) {
  if (!id) return "No machine";
  const m = d.exercise_machines[id];
  return m.archived ? `${m.name} (removed)` : m.name;
}

export function validateMachines(options: MachineOption[]) {
  const names = new Set(options.map((m) => m.name.trim().toLowerCase()));
  if (names.has("")) return "Enter a name for each machine.";
  if (names.size !== options.length)
    return "Give each machine a different name.";
}

export function saveMachines(
  d: Journal,
  exerciseId: string,
  initial: MachineOption[],
  edited: MachineOption[],
) {
  if (initial === edited) return;
  const options = edited.map(({ id, name }) => ({ id, name: name.trim() }));
  const error = validateMachines(options);
  if (error) throw Error(error);
  const existing = machinesFor(d, exerciseId, true);
  const active = existing.filter((m) => !m.archived);
  if (
    active.length !== initial.length ||
    active.some((m, i) => m.id !== initial[i].id || m.name !== initial[i].name)
  )
    throw Error(
      "Machines changed. Reopen the exercise to edit the current options.",
    );

  const retained = new Set(options.map((m) => m.id));
  for (const m of active) if (!retained.has(m.id)) m.archived = true;
  for (const [index, option] of options.entries()) {
    // Re-adding a removed name reconnects its history. Renames keep their ID.
    const id = active.some((m) => m.id === option.id)
      ? option.id
      : (existing.find(
          (m) =>
            m.archived && m.name.toLowerCase() === option.name.toLowerCase(),
        )?.id ?? option.id);
    d.exercise_machines[id] = {
      id,
      exercise_id: exerciseId,
      name: option.name,
      rank: index + 1,
      archived: false,
    };
  }
}
