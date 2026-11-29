import {
  Check,
  Clock3,
  Dumbbell,
  History,
  Layers,
  Play,
  Plus,
  Timer,
  Trash2,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import {
  append,
  type Draft,
  displayWeight,
  elapsed,
  entries,
  move,
  type Occurrence,
  occurrences,
  prefs,
  type SetRecord,
  setId,
  sets,
  undo,
} from "../data/model";
import { unlockAudio } from "../device";
import { EditSet } from "./Library";
import {
  clock,
  dateLabel,
  Empty,
  Menu,
  Picker,
  SearchBox,
  Thumbnail,
  timeLabel,
  useUI,
} from "./shared";
import { useWorkoutActions } from "./workout-actions";
export function TimerBar() {
  const { s, run, now } = useUI(),
    t = s.local.timer;
  if (!t) return null;
  const remaining = Math.max(0, Math.ceil((t.end - now) / 1000));
  function adjust(n: number) {
    void run((f) => {
      if (
        f.local.timer &&
        f.local.timer.set === t?.set &&
        !f.local.timer.alerted
      )
        f.local.timer.end = Math.max(Date.now(), f.local.timer.end + n * 1000);
    }, false);
  }
  return (
    <aside className="timerbar" aria-label="Rest timer">
      <Timer />
      <div>
        <small>Rest timer</small>
        <b>{remaining ? clock(remaining) : "Rest ended"}</b>
      </div>
      <div className="timer-controls">
        {remaining > 0 && (
          <>
            <button type="button" onClick={() => adjust(-15)}>
              −15s
            </button>
            <button type="button" onClick={() => adjust(15)}>
              +15s
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() =>
            run((f) => {
              f.local.timer = null;
            }, false)
          }
        >
          {remaining ? "Skip" : "Dismiss"}
        </button>
      </div>
    </aside>
  );
}
function DraftRow({
  o,
  n,
  draft,
  tracking,
}: {
  o: Occurrence;
  n: number;
  draft: Draft;
  tracking: "timed" | "reps";
}) {
  const { s, run, store, error } = useUI(),
    unit = prefs(s).unit;
  const weightInput = useRef<HTMLInputElement>(null),
    amountInput = useRef<HTMLInputElement>(null);
  const change = (field: "weight" | "amount", value: string) =>
    void run((f) => {
      const row = f.local.sections[o.id]?.rows[n];
      if (row) row[field] = value;
    }, false);
  const commit = (manual: boolean) => {
    unlockAudio();
    void store
      .recordSet(o.id, n, manual, {
        ...draft,
        weight: weightInput.current?.value ?? draft.weight,
        amount: amountInput.current?.value ?? draft.amount,
        unit,
      })
      .catch((e) => error(e.message));
  };
  return (
    <div className="set-row">
      <b className="set-num">{n}</b>
      <input
        aria-label={`Set ${n} weight in ${unit}`}
        inputMode="decimal"
        autoComplete="off"
        ref={weightInput}
        defaultValue={draft.weight}
        placeholder={
          draft.previous ? displayWeight(draft.previous.weight_kg, unit) : "—"
        }
        onChange={(e) => change("weight", e.target.value)}
        onBlur={() => commit(false)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
      <input
        aria-label={`Set ${n} ${tracking === "reps" ? "reps" : "seconds"}`}
        inputMode="numeric"
        autoComplete="off"
        ref={amountInput}
        defaultValue={draft.amount}
        placeholder={draft.previous ? String(draft.previous.amount) : "—"}
        onChange={(e) => change("amount", e.target.value)}
        onBlur={() => commit(false)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
      <button
        type="button"
        className="complete"
        aria-label={`Complete set ${n}`}
        onClick={() => commit(true)}
      >
        <Check size={19} />
      </button>
      <button
        type="button"
        className="icon remove-row"
        aria-label={`Remove set row ${n}`}
        onClick={() =>
          run((f) => {
            if (!f.data.completed_sets[setId(o.id, n)])
              delete f.local.sections[o.id].rows[n];
          }, false)
        }
      >
        <Trash2 />
      </button>
    </div>
  );
}
function ExerciseCard({
  o,
  index,
  total,
}: {
  o: Occurrence;
  index: number;
  total: number;
}) {
  const { s, run, detail, ask } = useUI(),
    view = s.local.sections[o.id],
    e = s.data.exercises[o.exercise_id],
    unit = prefs(s).unit;
  const [edit, setEdit] = useState<SetRecord | null>(null);
  if (!view || !e || view.hidden) return null;
  const rec = sets(s.data, o.id),
    nums = [
      ...new Set([
        ...Object.keys(view.rows).map(Number),
        ...rec.map((r) => r.set_number),
      ]),
    ].sort((a, b) => a - b);
  function shift(by: number) {
    void run((f) => {
      const visible = occurrences(f.data, o.workout_id).filter(
        (x) => !f.local.sections[x.id]?.hidden,
      );
      const target = visible[visible.findIndex((x) => x.id === o.id) + by];
      if (target) {
        const all = occurrences(f.data, o.workout_id);
        move(
          all,
          o.id,
          all.findIndex((x) => x.id === target.id) -
            all.findIndex((x) => x.id === o.id),
        );
      }
    });
  }
  async function remove() {
    if (
      !(await ask(
        rec.length ? "Hide this exercise?" : "Remove this exercise?",
        rec.length
          ? "Its completed sets and position stay in Saved workouts. Resume the workout to show it again."
          : "This removes the occurrence and its uncompleted rows from this workout.",
        "Continue",
      ))
    )
      return;
    await run((f) => {
      if (sets(f.data, o.id).length) f.local.sections[o.id].hidden = true;
      else {
        delete f.data.occurrences[o.id];
        delete f.local.sections[o.id];
      }
    });
  }
  return (
    <article className="exercise-card">
      <div className="exercise-head">
        <button
          type="button"
          className="exercise-toggle"
          aria-expanded={!view.collapsed}
          onClick={() =>
            run((f) => {
              const section = f.local.sections[o.id];
              section.collapsed = !section.collapsed;
            }, false)
          }
        >
          <Thumbnail exercise={e} />
          <span className="exercise-name">
            {e.name}
            {e.subtitle && <small>{e.subtitle}</small>}
          </span>
        </button>
        {nums.length > 0 && (
          <span
            className="set-progress"
            role="img"
            aria-label={`${rec.length} of ${nums.length} sets complete`}
            title={`${rec.length} of ${nums.length} sets complete`}
            style={{
              backgroundImage: `conic-gradient(var(--teal) ${(rec.length / nums.length) * 100}%, var(--line) 0)`,
            }}
          >
            <span>
              {rec.length}/{nums.length}
            </span>
          </span>
        )}
        <Menu
          label={`Options for ${e.name}`}
          items={[
            { text: "Notes and history", action: () => detail(e.id) },
            { text: "Move up", action: () => shift(-1), disabled: index === 0 },
            {
              text: "Move down",
              action: () => shift(1),
              disabled: index === total - 1,
            },
            {
              text: rec.length
                ? "Hide from current workout"
                : "Remove exercise",
              action: () => void remove(),
            },
          ]}
        />
      </div>
      {!view.collapsed && (
        <div className="set-table">
          <div className="set-row row-head">
            <span>Set</span>
            <span>Weight ({unit})</span>
            <span>{view.tracking === "reps" ? "Reps" : "Seconds"}</span>
            <span>Done</span>
            <span />
          </div>
          {nums.map((n) => {
            const r = rec.find((x) => x.set_number === n);
            return r ? (
              <div className="set-row logged" key={n}>
                <b className="set-num">{n}</b>
                <button
                  type="button"
                  className="record-value"
                  onClick={() => setEdit(r)}
                >
                  {displayWeight(r.weight_kg, unit)}
                </button>
                <button
                  type="button"
                  className="record-value"
                  onClick={() => setEdit(r)}
                >
                  {r.amount}
                  {r.tracking !== view.tracking
                    ? r.tracking === "reps"
                      ? " reps"
                      : " s"
                    : ""}
                </button>
                <span
                  role="img"
                  className="complete checked"
                  aria-label="Completed"
                >
                  <Check size={18} />
                </span>
                <Menu
                  label={`Recorded set ${n} options`}
                  items={[
                    { text: "Correct set", action: () => setEdit(r) },
                    {
                      text: "Undo completion",
                      action: async () => {
                        if (
                          await ask(
                            "Undo set completion?",
                            "This removes the recorded set and restores its inputs.",
                            "Undo set",
                          )
                        )
                          await run((f) => undo(f, r.id));
                      },
                    },
                  ]}
                />
              </div>
            ) : (
              <DraftRow
                key={`${n}-${unit}`}
                o={o}
                n={n}
                draft={view.rows[n]}
                tracking={view.tracking}
              />
            );
          })}
          <button
            type="button"
            className="add-row"
            onClick={() =>
              run((f) => {
                const v = f.local.sections[o.id],
                  max = Math.max(
                    0,
                    ...Object.keys(v.rows).map(Number),
                    ...sets(f.data, o.id).map((r) => r.set_number),
                  );
                v.rows[max + 1] = {
                  weight: "",
                  amount: "",
                  unit: prefs(f).unit,
                  previous: v.history?.[max + 1],
                };
              }, false)
            }
          >
            <Plus size={16} />
            Add set
          </button>
        </div>
      )}
      {edit && <EditSet record={edit} onClose={() => setEdit(null)} />}
    </article>
  );
}
export function Saved({ compact = false }: { compact?: boolean }) {
  const { s, now } = useUI(),
    actions = useWorkoutActions(),
    [q, setQ] = useState("");
  const workouts = Object.values(s.data.workouts)
    .filter((w) => w.name.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => b.started_at - a.started_at);
  const list = compact ? workouts.slice(0, 3) : workouts;
  return (
    <>
      {!compact && (
        <SearchBox
          value={q}
          onChange={setQ}
          placeholder="Search saved workouts"
        />
      )}
      <div className="panel saved">
        {list.map((w) => {
          const occ = occurrences(s.data, w.id),
            count = occ.reduce((sum, o) => sum + sets(s.data, o.id).length, 0);
          return (
            <div className="saved-item" key={w.id}>
              <div className="day-stamp">
                <small>
                  {new Date(w.started_at).toLocaleString(undefined, {
                    month: "short",
                  })}
                </small>
                <b>{new Date(w.started_at).getDate()}</b>
              </div>
              <div className="flex-grow">
                <strong>{w.name}</strong>
                <small>
                  {compact ? "" : `${dateLabel(w.started_at)} · `}
                  {timeLabel(w.started_at)} · {count} sets ·{" "}
                  {clock(elapsed(s.data, w.id, now))}
                </small>
              </div>
              <button
                type="button"
                className="btn small"
                onClick={() => actions.resume(w.id)}
              >
                Resume
              </button>
              <button
                type="button"
                className="icon"
                aria-label={`Delete workout “${w.name}” from ${dateLabel(w.started_at)} at ${timeLabel(w.started_at)}`}
                title="Delete workout"
                onClick={() => actions.delete(w)}
              >
                <Trash2 />
              </button>
            </div>
          );
        })}
        {!list.length && (
          <Empty>
            {q
              ? "No matching workouts."
              : "Your saved workouts will appear here, including sessions with zero sets."}
          </Empty>
        )}
      </div>
    </>
  );
}
function WeeklyActivity() {
  const { s, now } = useUI();
  const today = new Date(now).setHours(0, 0, 0, 0);
  const workouts = s.data.workouts;
  const days = useMemo(() => {
    const counts = new Map<number, number>();
    const first = new Date(today);
    first.setDate(first.getDate() - 6);
    for (const workout of Object.values(workouts)) {
      if (workout.started_at < first.getTime()) continue;
      const day = new Date(workout.started_at).setHours(0, 0, 0, 0);
      counts.set(day, (counts.get(day) ?? 0) + 1);
    }
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(first);
      date.setDate(first.getDate() + index);
      return {
        timestamp: date.getTime(),
        label: dateLabel(date.getTime()),
        weekday: date.toLocaleDateString(undefined, { weekday: "short" }),
        number: date.getDate(),
        count: counts.get(date.getTime()) ?? 0,
      };
    });
  }, [today, workouts]);
  const total = days.reduce((sum, day) => sum + day.count, 0);
  return (
    <section className="week-card">
      <h2 className="eyebrow">Last 7 days</h2>
      <p className="week-total">
        <strong>{total}</strong> {total === 1 ? "workout" : "workouts"}
      </p>
      <ol className="week-strip">
        {days.map(({ timestamp, label, weekday, number, count }) => (
          <li
            key={timestamp}
            aria-current={timestamp === today ? "date" : undefined}
          >
            <span className="sr-only">
              {label}, {count} {count === 1 ? "workout" : "workouts"}
            </span>
            <span aria-hidden="true">{weekday}</span>
            <b aria-hidden="true">{number}</b>
            <i aria-hidden="true" className={count ? "trained" : undefined} />
          </li>
        ))}
      </ol>
    </section>
  );
}
export function WorkoutView() {
  const { s, run, now } = useUI(),
    actions = useWorkoutActions(),
    [pick, setPick] = useState(false),
    w = s.local.active ? s.data.workouts[s.local.active] : null;
  const routines = Object.values(s.data.routines).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  if (!w)
    return (
      <>
        <div className="workout-overview">
          <WeeklyActivity />
          <section className="start-hero">
            <div className="hero-label">
              <Dumbbell size={18} />
              Freestyle
            </div>
            <h2>Start a workout</h2>
            <button
              type="button"
              className="btn"
              onClick={() => actions.start(null)}
            >
              <Plus />
              Empty workout
            </button>
          </section>
        </div>
        <div className="section-head">
          <h2>
            <Layers />
            Your routines
          </h2>
          <button
            type="button"
            className="text-link"
            onClick={() =>
              run((f) => {
                f.local.page = "Routines";
              }, false)
            }
          >
            Manage routines
          </button>
        </div>
        <div className="routine-grid">
          {routines.slice(0, 4).map((r) => (
            <button
              type="button"
              className="routine-tile"
              key={r.id}
              onClick={() => actions.start(r.id)}
            >
              <Layers />
              <span>
                <strong>{r.name}</strong>
                <small>{entries(s.data, r.id).length} exercises</small>
              </span>
              <Play size={19} />
            </button>
          ))}
        </div>
        {!routines.length && (
          <Empty>Create a routine to start with your usual exercises.</Empty>
        )}
        <div className="section-head">
          <h2>
            <History />
            Recent workouts
          </h2>
          <button
            type="button"
            className="text-link"
            onClick={() =>
              run((f) => {
                f.local.page = "Saved workouts";
              }, false)
            }
          >
            View all
          </button>
        </div>
        <Saved compact />
      </>
    );
  const visible = occurrences(s.data, w.id).filter(
    (o) => !s.local.sections[o.id]?.hidden,
  );
  return (
    <>
      <div className="active-head">
        <div>
          <span className="eyebrow">
            <span className="pulse" /> Active workout
          </span>
          <h2>{w.name}</h2>
          <div className="inline">
            <Clock3 size={16} />
            {clock(elapsed(s.data, w.id, now))} elapsed
          </div>
        </div>
        <Menu
          label="Workout options"
          items={[
            { text: "Finish workout", action: () => void actions.finish() },
            { text: "Delete workout", action: () => void actions.delete(w) },
          ]}
        />
      </div>
      {visible.map((o, i) => (
        <ExerciseCard key={o.id} o={o} index={i} total={visible.length} />
      ))}
      {!visible.length && (
        <Empty>Quick Add an exercise to start logging sets.</Empty>
      )}
      <button
        type="button"
        className="btn primary quick"
        onClick={() => setPick(true)}
      >
        <Plus />
        Quick Add
      </button>
      {pick && (
        <Picker
          title="Quick Add"
          quick
          onClose={() => setPick(false)}
          onPick={async (e) => {
            if (
              await run((f) => {
                append(f, f.data.exercises[e.id], true, Date.now());
              })
            )
              setPick(false);
          }}
        />
      )}
    </>
  );
}
