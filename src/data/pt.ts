import { v5 } from "uuid";
import {
  exerciseSection,
  type Journal,
  type PTEntry,
  type SessionData,
} from "./model";
import { weekdays } from "./schedule";

export function ptScheduleLabel(days: number) {
  if (!days || days === 127) return "Every day";
  return weekdays
    .filter((_, day) => days & (1 << day))
    .map((name) => name.slice(0, 3))
    .join(", ");
}

function ptExercises(data: Journal) {
  return Object.values(data.exercises)
    .filter((e) => !e.archived && e.pt_weekdays != null)
    .sort((a, b) => a.name.localeCompare(b.name));
}

// Android can evaluate the weekly schedule without opening the WebView.
// Keep timestamps so a time zone change also moves the local day boundary.
export function ptReminderPlan(data: Journal) {
  const exercises = ptExercises(data);
  if (!exercises.length) return [];
  const latest = new Map<string, number>();
  for (const set of Object.values(data.completed_sets)) {
    const id = data.occurrences[set.occurrence_id].exercise_id;
    if ((latest.get(id) ?? 0) < set.completed_at)
      latest.set(id, set.completed_at);
  }
  return exercises.map((e) => ({
    name: e.name,
    days: e.pt_weekdays || 127,
    completedAt: latest.get(e.id),
  }));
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
  const exercises = ptExercises(data).filter(
    (e) => (e.pt_weekdays || 127) & day,
  );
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
