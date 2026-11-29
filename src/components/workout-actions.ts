import {
  finishWorkout,
  resume,
  type SessionData,
  start,
  type Workout,
} from "../data/model";
import { deleteWorkout } from "../data/store";
import {
  type RoutineChoice,
  saveWorkoutRoutine,
} from "../data/workout-routine";
import { dateLabel, timeLabel, useUI } from "./shared";

export function useWorkoutActions() {
  const { s, run, ask, askToFinish } = useUI();
  function transition(
    action: string,
    perform: (s: SessionData, now: number) => void,
    endsSession = true,
  ) {
    const active = s.local.active;
    const confirm = (choice: RoutineChoice) =>
      run((f) => {
        if (f.local.active !== active)
          throw Error("The active workout has changed.");
        if (active && choice.kind !== "skip")
          saveWorkoutRoutine(f, active, choice);
        perform(f, Date.now());
      });
    if (active && endsSession)
      askToFinish({ workoutId: active, action, confirm });
    else void confirm({ kind: "skip" });
  }
  return {
    start: (id: string | null) =>
      transition("Start new workout", (f, now) => start(f, id, now)),
    resume: (id: string) =>
      transition(
        "Resume workout",
        (f, now) => resume(f, id, now),
        id !== s.local.active,
      ),
    finish: () => transition("Finish workout", finishWorkout),
    delete: async (w: Workout) => {
      if (
        await ask(
          "Delete workout?",
          `This permanently deletes “${w.name}” from ${dateLabel(w.started_at)} at ${timeLabel(w.started_at)} and removes its sets from your exercise history.`,
          "Delete workout",
        )
      )
        await run((f) => deleteWorkout(f, w.id));
    },
  };
}
