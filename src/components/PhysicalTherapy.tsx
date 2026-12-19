import { ChevronDown, CircleCheck, Info } from "lucide-react";
import { useMemo } from "react";
import { ptForDay, togglePT } from "../data/pt";
import { Empty, Thumbnail, useUI } from "./shared";
import { SetTable } from "./Workout";

export function PhysicalTherapy() {
  const { s, now, run, detail } = useUI();
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  const today = useMemo(() => ptForDay(s, midnight), [s, midnight]);
  const done = today.filter(({ sources }) => sources.length).length;
  const date = new Date(midnight).toLocaleDateString(undefined, {
    weekday: "long",
    month: "short",
    day: "numeric",
  });
  return (
    <>
      <div className="section-head">
        <h2>Today</h2>
        <button
          type="button"
          className="text-link"
          onClick={() =>
            run((f) => {
              f.local.page = "Exercises";
            }, false)
          }
        >
          Manage exercises
        </button>
      </div>
      <div className="split pt-summary">
        <span>{date}</span>
        {!!today.length && (
          <strong role="status">
            {done} of {today.length} done
          </strong>
        )}
      </div>
      {!today.length && (
        <Empty>
          No PT exercises scheduled today. Turn on Physical therapy in the
          exercise editor to add one.
        </Empty>
      )}
      {today.map(({ exercise, pt, sources }) => {
        const o = pt.occurrence;
        const view = s.local.pt?.[o.id];
        const expanded =
          view?.tracking === exercise.tracking && !view.collapsed;
        return (
          <article
            className="exercise-card"
            aria-label={exercise.name}
            key={o.id}
          >
            <div className="exercise-head">
              <button
                type="button"
                className="exercise-toggle"
                aria-expanded={expanded}
                onClick={() => run((f) => togglePT(f, pt, Date.now()), false)}
              >
                <Thumbnail exercise={exercise} />
                <span className="exercise-name flex-grow">
                  {exercise.name}
                  {exercise.subtitle && <small>{exercise.subtitle}</small>}
                  {sources.length ? (
                    sources.map(({ workout, count }) => (
                      <small className="pt-credit" key={workout.id}>
                        {count} {count === 1 ? "set" : "sets"} in{" "}
                        {workout.pt_date ? "PT" : workout.name}
                      </small>
                    ))
                  ) : (
                    <small>
                      {exercise.tracking === "reps" ? "Repetitions" : "Timed"}
                    </small>
                  )}
                </span>
                {sources.length > 0 && (
                  <CircleCheck className="pt-credit" aria-label="Done" />
                )}
                <ChevronDown
                  className="pt-chevron"
                  size={18}
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                className="icon"
                aria-label={`Notes and history for ${exercise.name}`}
                onClick={() => detail(exercise.id, view?.machineId)}
              >
                <Info />
              </button>
            </div>
            {expanded && <SetTable o={o} />}
          </article>
        );
      })}
    </>
  );
}
