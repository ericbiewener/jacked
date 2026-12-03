import { Pencil, Play, Plus } from "lucide-react";
import { useState } from "react";
import { type Routine, routineBlocks } from "../data/model";
import {
  cycleDay,
  planDay,
  scheduleDayLabel,
  scheduleDays,
} from "../data/schedule";
import { RoutineEditor } from "./Routines";
import { Modal, useUI } from "./shared";
import { useWorkoutActions } from "./workout-actions";

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

function DayPlanEditor({
  day,
  routine,
  onClose,
}: {
  day: number;
  routine?: Routine;
  onClose: () => void;
}) {
  const { s, run } = useUI();
  const [choice, setChoice] = useState(routine?.id ?? "");
  const [creating, setCreating] = useState(false);
  const routines = Object.values(s.data.routines).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  return (
    <Modal title={`Plan for ${scheduleDayLabel(day)}`} onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (await run((f) => planDay(f, day, choice || null))) onClose();
        }}
      >
        <label>
          Planned workout
          <select value={choice} onChange={(e) => setChoice(e.target.value)}>
            <option value="">Rest day</option>
            {routines.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <div className="split plan-editor-actions">
          <button
            type="button"
            className="text-link"
            onClick={() => setCreating(true)}
          >
            <Plus /> New routine
          </button>
          <button type="submit" className="btn primary">
            Save plan
          </button>
        </div>
      </form>
      {creating && (
        <RoutineEditor
          onClose={(id) => {
            setCreating(false);
            if (id) setChoice(id);
          }}
        />
      )}
    </Modal>
  );
}

export function WorkoutSchedule() {
  const { s, now } = useUI();
  const actions = useWorkoutActions();
  const today = cycleDay(new Date(now));
  const [picked, setPicked] = useState<number | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const selected = picked ?? today;
  const plans = new Map(
    Object.values(s.data.schedule_days).map((p) => [
      p.day,
      s.data.routines[p.routine_id],
    ]),
  );
  const routine = plans.get(selected);
  return (
    <section className="workout-schedule" aria-label="Two-week schedule">
      <div className="schedule-grid">
        {scheduleDays.map(({ day, label: dayLabel }) => {
          const planned = plans.get(day);
          const label = `${dayLabel}${day === today ? ", today" : ""}, ${planned?.name ?? "Rest day"}`;
          return (
            <button
              type="button"
              key={day}
              className="schedule-day"
              data-planned={!!planned}
              aria-current={day === today ? "date" : undefined}
              aria-pressed={selected === day}
              aria-label={label}
              title={label}
              onClick={() => setPicked(day === today ? null : day)}
            >
              {planned &&
                graphemes.segment(planned.name.trimStart()).containing(0)
                  ?.segment}
            </button>
          );
        })}
      </div>
      <div className="panel day-plan">
        <div className="flex-grow">
          <small>
            {selected === today ? "Today · " : ""}
            {scheduleDayLabel(selected)}
          </small>
          <h3>{routine?.name ?? "Rest day"}</h3>
          {routine && (
            <small>
              {routineBlocks(s.data, routine.id)
                .map((block) =>
                  block
                    .map((entry) => s.data.exercises[entry.exercise_id].name)
                    .join(" + "),
                )
                .join(" · ") || "No exercises yet"}
            </small>
          )}
        </div>
        <button
          type="button"
          className="icon"
          aria-label="Edit day plan"
          title="Edit day plan"
          onClick={() => setEditing(selected)}
        >
          <Pencil />
        </button>
        {selected === today && routine && (
          <button
            type="button"
            className="btn primary icon"
            aria-label={`Start ${routine.name}`}
            title={`Start ${routine.name}`}
            onClick={() => actions.start(routine.id)}
          >
            <Play />
          </button>
        )}
      </div>
      {editing !== null && (
        <DayPlanEditor
          day={editing}
          routine={plans.get(editing)}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}
