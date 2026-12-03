import {
  complete,
  finishWorkout,
  ids,
  newExercise,
  type SessionData,
  start,
} from "./model";
import { planDay } from "./schedule";
export function seedDemo(s: SessionData) {
  const exercises = [
    "Barbell bench press",
    "Seated cable row",
    "Overhead press",
    "Back squat",
    "Romanian deadlift",
    "Weighted plank",
  ].map(newExercise);
  exercises[0].notes = "Set the safeties just below chest height.";
  exercises[5].tracking = "timed";
  for (const e of exercises) s.data.exercises[e.id] = e;
  const create = (name: string, indexes: number[]) => {
    const id = ids();
    s.data.routines[id] = { id, name };
    indexes.forEach((idx, i) => {
      const eid = ids();
      s.data.routine_entries[eid] = {
        id: eid,
        routine_id: id,
        exercise_id: exercises[idx].id,
        rank: i + 1,
        default_sets: null,
        superset_id: null,
        superset_rest: null,
        ignore_rest_timer: false,
      };
    });
    return id;
  };
  const upper = create("Upper body", [0, 1, 2]),
    lower = create("Lower body", [3, 4, 5]);
  for (const day of [1, 5, 10]) planDay(s, day, upper);
  for (const day of [3, 8, 12]) planDay(s, day, lower);
  const now = Date.now();
  for (const [days, routine] of [
    [4, lower],
    [2, upper],
  ] as const) {
    const time = now - days * 86400000;
    start(s, routine, time);
    const list = Object.values(s.data.occurrences).filter(
      (o) => o.workout_id === s.local.active,
    );
    for (const [i, o] of list.entries())
      for (let n = 1; n <= 3; n++) {
        s.local.sections[o.id].rows[n] = {
          unit: "lb",
          weight: String([100, 80, 45][i]),
          amount: String(exercises[5].id === o.exercise_id ? 30 : 10 - n + 1),
        };
        complete(s, o.id, n, true, time + (i * 3 + n) * 180000);
      }
    finishWorkout(s, time + 42 * 60000);
  }
}
