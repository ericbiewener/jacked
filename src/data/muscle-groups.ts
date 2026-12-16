import type { Exercise } from "./model";

// Stored in exercises.muscle_groups. Each tag has a permanent bit.
export const muscleGroups = [
  { name: "Chest", bit: 1 },
  { name: "Back", bit: 2 },
  { name: "Arms", bit: 4 },
  { name: "Legs", bit: 8 },
  { name: "Core", bit: 16 },
  { name: "Shoulders", bit: 32 },
] as const;

export function matchesExercise(e: Exercise, query: string, group: number) {
  return (
    (!group || !!((e.muscle_groups ?? 0) & group)) &&
    e.name.toLowerCase().includes(query.trim().toLowerCase())
  );
}

// Apply only the tags toggled since editing began, preserving other devices' edits.
export function mergeMuscleGroups(
  base: number | null,
  edited: number | null,
  current: number | null,
) {
  const changed = (base ?? 0) ^ (edited ?? 0);
  return ((current ?? 0) & ~changed) | ((edited ?? 0) & changed) || null;
}
