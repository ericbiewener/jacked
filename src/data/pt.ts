import { v5 } from "uuid";
import { exerciseSection, type PTEntry, type SessionData } from "./model";
import { weekdays } from "./schedule";

export function ptScheduleLabel(days: number) {
  if (!days || days === 127) return "Every day";
  return weekdays
    .filter((_, day) => days & (1 << day))
    .map((name) => name.slice(0, 3))
    .join(", ");
}

export function ptForDay({ data, owner }: SessionData, midnight: number) {
  const today = new Date(midnight);
  const date = [today.getFullYear(), today.getMonth() + 1, today.getDate()]
    .map((n) => String(n).padStart(2, "0"))
    .join("-");
  const day = 1 << today.getDay();
  const tomorrow = today.setDate(today.getDate() + 1);
  // Both devices can start the same day's log offline.
  const workoutId = v5(`pt-${date}`, owner);
  const exercises = Object.values(data.exercises)
    .filter(
      (e) =>
        !e.archived &&
        e.pt_weekdays != null &&
        (e.pt_weekdays === 0 || (e.pt_weekdays & day) !== 0),
    )
    .sort((a, b) => a.name.localeCompare(b.name));
  const credits = new Map<string, Map<string, number>>();
  for (const set of Object.values(data.completed_sets)) {
    if (set.completed_at < midnight || set.completed_at >= tomorrow) continue;
    const o = data.occurrences[set.occurrence_id];
    const counts = credits.get(o.exercise_id) ?? new Map<string, number>();
    counts.set(o.workout_id, (counts.get(o.workout_id) ?? 0) + 1);
    credits.set(o.exercise_id, counts);
  }
  return exercises.map((exercise) => {
    const pt: PTEntry = {
      date,
      occurrence: {
        id: v5(exercise.id, workoutId),
        workout_id: workoutId,
        exercise_id: exercise.id,
        rank: 1,
        default_sets: null,
        superset_id: null,
        superset_rest: null,
      },
    };
    const sources = Array.from(
      credits.get(exercise.id) ?? [],
      ([id, count]) => ({
        workout: data.workouts[id],
        count,
      }),
    );
    return { exercise, pt, sources };
  });
}

export function togglePT(s: SessionData, pt: PTEntry, now: number) {
  const { id, exercise_id, workout_id } = pt.occurrence;
  const exercise = s.data.exercises[exercise_id];
  s.local.pt ??= {};
  const sections = s.local.pt;
  for (const [key, view] of Object.entries(sections))
    if (view.pt.date !== pt.date) delete sections[key];
  const current = sections[id];
  if (current && current.tracking === exercise.tracking) {
    current.collapsed = !current.collapsed;
    return;
  }
  const start = s.data.workouts[workout_id]?.started_at ?? now;
  sections[id] = { ...exerciseSection(s, exercise, start), pt };
}
