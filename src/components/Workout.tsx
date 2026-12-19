import {
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  History,
  Layers,
  Link2,
  Maximize2,
  Minimize2,
  Play,
  Plus,
  Timer,
  Trash2,
} from "lucide-react";
import {
  type FocusEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { machineName } from "../data/machines";
import {
  addSetRow,
  append,
  type Draft,
  displayWeight,
  elapsed,
  getSection,
  matchesPlan,
  type Occurrence,
  occurrences,
  prefs,
  routineBlocks,
  runningRestTimer,
  type Section,
  type SessionData,
  type SetRecord,
  setId,
  sets,
  suggestedWeightKg,
  supersetRounds,
  undo,
  whole,
} from "../data/model";
import {
  applySupersetEdit,
  exerciseBlocks,
  moveExerciseBlock,
  restMember,
} from "../data/supersets";
import { unlockAudio } from "../device";
import { EditSet } from "./Library";
import { useMachinePicker } from "./Machines";
import { SupersetEditor } from "./SupersetEditor";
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
    t = runningRestTimer(s.local.timer, now);
  if (!t) return null;
  function adjust(n: number) {
    void run((f) => {
      const at = Date.now();
      const timer = runningRestTimer(f.local.timer, at);
      if (timer && timer.set === t?.set)
        timer.end = Math.max(at, timer.end + n * 1000);
    }, false);
  }
  return (
    <aside className="timerbar" aria-label="Rest timer">
      <Timer />
      <div>
        <small>Rest timer</small>
        <b>{clock(Math.ceil((t.end - now) / 1000))}</b>
      </div>
      <div className="timer-controls">
        <button type="button" onClick={() => adjust(-15)}>
          −15s
        </button>
        <button type="button" onClick={() => adjust(15)}>
          +15s
        </button>
        <button
          type="button"
          onClick={() =>
            run((f) => {
              if (f.local.timer?.set === t.set) f.local.timer = null;
            }, false)
          }
        >
          Skip
        </button>
      </div>
    </aside>
  );
}
function DraftRow({
  o,
  n,
  current,
  draft,
  tracking,
  inRound,
}: {
  o: Occurrence;
  n: number;
  current: boolean;
  draft: Draft;
  tracking: "timed" | "reps";
  inRound: boolean;
}) {
  const { s, run, store, error } = useUI(),
    unit = prefs(s).unit,
    suggestedWeight = suggestedWeightKg(s, o.id, n, draft),
    suggested =
      suggestedWeight == null ? "" : displayWeight(suggestedWeight, unit),
    startedAt = draft.stopwatchStartedAt;
  const weightInput = useRef<HTMLInputElement>(null),
    amountInput = useRef<HTMLInputElement>(null),
    completeButton = useRef<HTMLButtonElement>(null);
  const pendingCompletion = useRef<number | undefined>(undefined);
  useLayoutEffect(() => {
    if (!current) return;
    return () => window.clearTimeout(pendingCompletion.current);
  }, [current]);
  useLayoutEffect(() => {
    if (draft.weight === undefined && weightInput.current)
      weightInput.current.value = suggested;
  }, [draft.weight, suggested]);
  const editDraft = (edit: (row: Draft) => void) =>
    void run((f) => {
      const view = getSection(f, o.id);
      if (
        view &&
        (view.rows[n] || inRound) &&
        !f.data.completed_sets[setId(o.id, n)]
      ) {
        view.rows[n] ??= { ...draft };
        edit(view.rows[n]);
      }
    }, false);
  function startStopwatch() {
    const at = Date.now();
    editDraft((row) => {
      row.stopwatchStartedAt ??= at;
    });
  }
  const commit = (manual: boolean) => {
    if (!current || startedAt !== undefined) return;
    unlockAudio();
    const weight = weightInput.current?.value;
    void store
      .recordSet(o.id, n, manual, {
        ...draft,
        weight:
          draft.weight === undefined && weight === suggested
            ? undefined
            : weight,
        amount: amountInput.current?.value ?? draft.amount,
        unit,
      })
      .catch((e) => error(e.message));
  };
  function commitOnBlur(e: FocusEvent<HTMLInputElement>) {
    window.clearTimeout(pendingCompletion.current);
    if (
      e.relatedTarget === completeButton.current ||
      !e.currentTarget.parentElement?.contains(e.relatedTarget)
    )
      commit(false);
  }
  return (
    <fieldset className="set-row" aria-label={`Set ${n}`} disabled={!current}>
      {!inRound && <b className="set-num">{n}</b>}
      <input
        aria-label={`Set ${n} weight in ${unit}`}
        inputMode="decimal"
        autoComplete="off"
        ref={weightInput}
        onBlur={commitOnBlur}
        onFocus={(e) => e.currentTarget.select()}
        defaultValue={draft.weight ?? suggested}
        placeholder="0"
        onChange={(e) => {
          const weight = e.currentTarget.value;
          editDraft((row) => {
            row.weight = weight;
            delete row.copiedWeightKg;
          });
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
      <input
        key={startedAt ?? "manual"}
        aria-label={`Set ${n} ${tracking === "reps" ? "reps" : "seconds"}`}
        inputMode="numeric"
        autoComplete="off"
        ref={amountInput}
        onBlur={commitOnBlur}
        onFocus={(e) => e.currentTarget.select()}
        disabled={startedAt !== undefined}
        defaultValue={draft.amount}
        placeholder={draft.previous ? String(draft.previous.amount) : "—"}
        onChange={(e) => {
          const amount = e.currentTarget.value;
          editDraft((row) => {
            row.amount = amount;
          });
          // Only typing starts the delay. Restored drafts and stopwatch results stay editable.
          window.clearTimeout(pendingCompletion.current);
          if (whole(amount))
            pendingCompletion.current = window.setTimeout(
              () => commit(false),
              750,
            );
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
      <button
        type="button"
        className="complete"
        ref={completeButton}
        aria-label={`Complete set ${n}`}
        disabled={startedAt !== undefined}
        onClick={() => commit(true)}
      >
        <Check size={19} />
      </button>
      {!inRound && (
        <button
          type="button"
          className="icon remove-row"
          aria-label={`Remove set row ${n}`}
          onClick={() =>
            run((f) => {
              if (!f.data.completed_sets[setId(o.id, n)])
                delete getSection(f, o.id).rows[n];
            }, false)
          }
        >
          <Trash2 />
        </button>
      )}
      {tracking === "timed" && current && (
        <button
          type="button"
          className="set-stopwatch"
          aria-label={`Start stopwatch for set ${n}`}
          aria-haspopup="dialog"
          onPointerDown={(e) => e.currentTarget.focus()}
          onClick={startStopwatch}
        >
          <Timer size={16} /> Start stopwatch
        </button>
      )}
    </fieldset>
  );
}
function SetRow({
  o,
  n,
  current,
  inRound = false,
}: {
  o: Occurrence;
  n: number;
  current: boolean;
  inRound?: boolean;
}) {
  const { s, ask, run } = useUI();
  const [edit, setEdit] = useState<SetRecord | null>(null);
  const r = s.data.completed_sets[setId(o.id, n)];
  const view = getSection(s, o.id);
  const unit = prefs(s).unit;
  if (!r) {
    const last = n > 1 ? s.data.completed_sets[setId(o.id, n - 1)] : undefined;
    const draft = view.rows[n] ?? {
      amount: "",
      unit,
      previous:
        view.history?.[n] ??
        (last && matchesPlan(last, view) ? last : undefined),
    };
    return (
      <DraftRow
        key={`${n}-${unit}-${view.machineId}`}
        o={o}
        n={n}
        current={current}
        draft={draft}
        tracking={view.tracking}
        inRound={inRound}
      />
    );
  }
  return (
    <>
      <div className="set-row logged">
        {!inRound && <b className="set-num">{n}</b>}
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
        <span role="img" className="complete checked" aria-label="Completed">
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
        {(r.machine_id || view.machineId) && (
          <small className="logged-machine">
            {machineName(s.data, r.machine_id)}
          </small>
        )}
      </div>
      {edit && <EditSet record={edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function setNumbers(view: Section, rec: SetRecord[]) {
  return [
    ...new Set([
      ...Object.keys(view.rows).map(Number),
      ...rec.map((r) => r.set_number),
    ]),
  ].sort((a, b) => a - b);
}

export function SetTable({ o, nums }: { o: Occurrence; nums?: number[] }) {
  const { s, run } = useUI();
  const { picker, switching } = useMachinePicker();
  const view = getSection(s, o.id);
  const unit = prefs(s).unit;
  const numbers = nums ?? setNumbers(view, sets(s.data, o.id));
  const current = numbers.find((n) => !s.data.completed_sets[setId(o.id, n)]);
  return (
    <div className="set-table">
      {picker(o)}
      <div className="set-row row-head">
        <span>Set</span>
        <span>Weight ({unit})</span>
        <span>{view.tracking === "reps" ? "Reps" : "Seconds"}</span>
        <span>Done</span>
        <span />
      </div>
      {numbers.map((n) => (
        <SetRow key={n} o={o} n={n} current={!switching && n === current} />
      ))}
      <button
        type="button"
        className="add-row"
        onClick={() => run((f) => addSetRow(f, o.id), false)}
      >
        <Plus size={16} />
        Add set
      </button>
    </div>
  );
}

type CardAction = { text: string; action: () => void; disabled?: boolean };

function CardTitle({
  children,
  name,
  collapsed,
  onToggle,
  onMaximize,
}: {
  children: ReactNode;
  name: string;
  collapsed: boolean;
  onToggle: () => void;
  onMaximize?: () => void;
}) {
  const maximize = useRef<HTMLButtonElement>(null);
  const focused = !onMaximize;
  const wasFocused = useRef(focused);
  useLayoutEffect(() => {
    if (wasFocused.current && !focused) maximize.current?.focus();
    wasFocused.current = focused;
  }, [focused]);
  if (focused)
    return (
      <h3 className="exercise-title" aria-live="polite">
        {children}
      </h3>
    );
  return (
    <>
      <button
        type="button"
        className="exercise-toggle"
        aria-expanded={!collapsed}
        onClick={onToggle}
      >
        {children}
      </button>
      <button
        type="button"
        className="icon"
        ref={maximize}
        aria-label={`Focus on ${name}`}
        title={`Focus on ${name}`}
        onClick={onMaximize}
      >
        <Maximize2 aria-hidden="true" />
      </button>
    </>
  );
}

function ExerciseCard({
  o,
  actions,
  onMaximize,
}: {
  o: Occurrence;
  actions: CardAction[];
  onMaximize?: () => void;
}) {
  const { s, run, detail, ask } = useUI(),
    view = s.local.sections[o.id],
    e = s.data.exercises[o.exercise_id];
  if (!view || !e || view.hidden) return null;
  const collapsed = !!onMaximize && view.collapsed,
    rec = sets(s.data, o.id),
    nums = setNumbers(view, rec);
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
      if (f.local.focusedOccurrence !== null) {
        const blocks = workoutBlocks(f, o.workout_id);
        const i = blocks.findIndex(([first]) => first.id === o.id);
        f.local.focusedOccurrence = (blocks[i + 1] ?? blocks[i - 1])?.[0].id;
      }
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
        <CardTitle
          name={e.name}
          collapsed={collapsed}
          onMaximize={onMaximize}
          onToggle={() =>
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
        </CardTitle>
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
            {
              text: "Notes and history",
              action: () => detail(e.id, view.machineId),
            },
            ...actions,
            {
              text: rec.length
                ? "Hide from current workout"
                : "Remove exercise",
              action: () => void remove(),
            },
          ]}
        />
      </div>
      {!collapsed && <SetTable o={o} nums={nums} />}
    </article>
  );
}
function SupersetCard({
  members,
  actions,
  onMaximize,
}: {
  members: Occurrence[];
  actions: CardAction[];
  onMaximize?: () => void;
}) {
  const { s, detail, run } = useUI();
  const [review, setReview] = useState<number | null>(null);
  const { picker, switching } = useMachinePicker();
  const { visible, completed, last } = supersetRounds(s, members);
  const sectionId = visible[0].id;
  const focused = !onMaximize;
  const collapsed =
    !focused && (s.local.sections[sectionId].supersetCollapsed ?? true);
  let current = 1;
  while (current <= last && completed.every((rounds) => rounds.has(current)))
    current++;
  const selected = Math.min(review ?? current, last);
  const rounds = focused
    ? Array.from({ length: last }, (_, i) => i + 1)
    : [selected];
  const next = completed.findIndex((done) => !done.has(current));
  const sharedLabels =
    focused &&
    visible.every(
      (o) =>
        s.local.sections[o.id].tracking ===
        s.local.sections[sectionId].tracking,
    );
  function labels(id: string) {
    return (
      <div className="set-row row-head">
        <span>Weight ({prefs(s).unit})</span>
        <span>
          {s.local.sections[id].tracking === "reps" ? "Reps" : "Seconds"}
        </span>
        <span>Done</span>
      </div>
    );
  }
  const trigger = restMember(members);
  const navigate = (n: number) => setReview(n === current ? null : n);
  async function addRound() {
    const saved = await run((f) => {
      const { workout_id, superset_id } = members[0];
      if (f.local.active !== workout_id) return;
      const group = occurrences(f.data, workout_id).filter(
        (o) => o.superset_id === superset_id,
      );
      if (group.length < 2) return;
      const plan = supersetRounds(f, group);
      for (const o of plan.visible) addSetRow(f, o.id, plan.last + 1);
    }, false);
    if (!focused && saved) setReview(null);
  }
  return (
    <article className="exercise-card superset-card" aria-label="Superset">
      <div className="exercise-head">
        <CardTitle
          name="superset"
          collapsed={collapsed}
          onMaximize={onMaximize}
          onToggle={() =>
            run((f) => {
              const section = f.local.sections[sectionId];
              if (section)
                section.supersetCollapsed = !(
                  section.supersetCollapsed ?? true
                );
            }, false)
          }
        >
          <span className="thumbnail">
            <Link2 />
          </span>
          <span className="exercise-name">
            Superset
            <small>
              {collapsed
                ? visible
                    .map((o) => s.data.exercises[o.exercise_id].name)
                    .join(" + ")
                : trigger
                  ? `Rest after ${s.data.exercises[trigger.exercise_id].name}`
                  : "Rest off"}
            </small>
          </span>
        </CardTitle>
        <Menu label="Superset options" items={actions} />
      </div>
      {!collapsed && (
        <div className="set-table">
          {!focused && (
            <div className="round-nav">
              <strong aria-live="polite">
                Round {selected} of {last}
              </strong>
              <button
                type="button"
                className="icon"
                aria-label="Previous round"
                disabled={selected <= 1}
                onClick={() => navigate(selected - 1)}
              >
                <ChevronLeft />
              </button>
              <button
                type="button"
                className="icon"
                aria-label="Next round"
                disabled={selected >= last}
                onClick={() => navigate(selected + 1)}
              >
                <ChevronRight />
              </button>
            </div>
          )}
          {rounds.map((round) => (
            <section
              className="superset-round"
              key={round}
              aria-label={`Round ${round}`}
            >
              {focused && (
                <div className="round-heading">
                  <h4>
                    Round {round} of {last}
                  </h4>
                  {sharedLabels && labels(sectionId)}
                </div>
              )}
              {visible.map((o, i) => {
                const e = s.data.exercises[o.exercise_id];
                const upNext = round === current && i === next;
                const future = round > current && !completed[i].has(round);
                return (
                  <section
                    className={`round-member${upNext ? " next-member" : ""}`}
                    key={o.id}
                    aria-label={e.name}
                  >
                    <div className="round-info">
                      <div className="round-name">
                        <button
                          type="button"
                          disabled={future}
                          onClick={() =>
                            detail(e.id, s.local.sections[o.id].machineId)
                          }
                        >
                          {e.name}
                        </button>
                        {upNext && <small>Up next</small>}
                      </div>
                      {e.subtitle && <small>{e.subtitle}</small>}
                    </div>
                    {round === current && !completed[i].has(round) && picker(o)}
                    {!sharedLabels && labels(o.id)}
                    <SetRow
                      o={o}
                      n={round}
                      current={!switching && round === current}
                      inRound
                    />
                  </section>
                );
              })}
            </section>
          ))}
          <button type="button" className="add-row" onClick={addRound}>
            <Plus size={16} />
            Add round
          </button>
        </div>
      )}
    </article>
  );
}

export function Saved({ compact = false }: { compact?: boolean }) {
  const { s } = useUI(),
    actions = useWorkoutActions(),
    [q, setQ] = useState("");
  const workouts = Object.values(s.data.workouts)
    .filter((w) => !w.pt_date && w.name.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => b.started_at - a.started_at);
  const list = compact ? workouts.slice(0, 3) : workouts;
  return (
    <>
      {!compact && (
        <SearchBox
          value={q}
          onChange={setQ}
          placeholder="Search"
          label="Search saved workouts"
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
                  {clock(elapsed(s.data, w.id))}
                </small>
              </div>
              <Menu
                label={`Options for “${w.name}” from ${dateLabel(w.started_at)} at ${timeLabel(w.started_at)}`}
                items={[
                  { text: "Resume", action: () => actions.resume(w.id) },
                  {
                    text: "Delete workout",
                    action: () => void actions.delete(w),
                  },
                ]}
              />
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
function workoutBlocks(s: SessionData, id: string) {
  return exerciseBlocks(occurrences(s.data, id)).filter((block) =>
    block.some((o) => s.local.sections[o.id] && !s.local.sections[o.id].hidden),
  );
}

export function WorkoutView() {
  const { s, run, now } = useUI(),
    actions = useWorkoutActions(),
    [pick, setPick] = useState(false),
    [group, setGroup] = useState<Occurrence[] | null>(null),
    w = s.local.active ? s.data.workouts[s.local.active] : null;
  const title = useRef<HTMLHeadingElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const focusId = s.local.focusedOccurrence;
  useLayoutEffect(() => {
    if (focusId !== null) content.current?.scrollTo(0, 0);
  }, [focusId]);
  const previousActive = useRef(s.local.active);
  useEffect(() => {
    if (s.local.active && s.local.active !== previousActive.current)
      title.current?.focus();
    previousActive.current = s.local.active;
  }, [s.local.active]);
  const routines = Object.values(s.data.routines).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  if (!w)
    return (
      <>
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
            <div className="routine-tile" key={r.id}>
              <Layers aria-hidden="true" />
              <span className="flex-grow">
                <strong>{r.name}</strong>
                <small>
                  {r.is_combo && "Combo · "}
                  {routineBlocks(s.data, r.id).flat().length} exercises
                </small>
              </span>
              <button
                type="button"
                className="btn icon"
                aria-label={`Start routine “${r.name}”`}
                title={`Start routine “${r.name}”`}
                onClick={() => actions.start(r.id)}
              >
                <Play aria-hidden="true" />
              </button>
            </div>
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
  const blocks = workoutBlocks(s, w.id);
  const visible = blocks.flat().filter((o) => !s.local.sections[o.id]?.hidden);
  const index =
    focusId === null
      ? -1
      : Math.max(
          0,
          blocks.findIndex((block) => block.some((o) => o.id === focusId)),
        );
  const focused = blocks[index];
  const last = index === blocks.length - 1;
  const focus = (id: string | null) =>
    run((f) => {
      if (f.local.active === w.id) f.local.focusedOccurrence = id;
    }, false);
  function shift(anchor: Occurrence, by: number) {
    void run((f) => {
      const current = workoutBlocks(f, anchor.workout_id);
      const index = current.findIndex((block) =>
        block.some((o) => o.id === anchor.id),
      );
      const target = current[index + by]?.[0];
      if (index >= 0 && target)
        moveExerciseBlock(
          occurrences(f.data, anchor.workout_id),
          anchor.id,
          target.id,
        );
    });
  }
  return (
    <>
      <div className="active-head">
        <h2 ref={title} tabIndex={-1}>
          {w.name}
        </h2>
        <span className="inline" role="timer" aria-label="Elapsed time">
          <Clock3 size={16} aria-hidden="true" />
          {clock(elapsed(s.data, w.id, now))} elapsed
        </span>
        {focused && (
          <button
            type="button"
            className="btn icon"
            aria-label="Minimize exercise"
            title="Show all exercises"
            onClick={() => focus(null)}
          >
            <Minimize2 aria-hidden="true" />
          </button>
        )}
      </div>
      <div ref={content} className={focused ? "focus-content" : undefined}>
        {focused && (
          <div className="focus-position" aria-live="polite">
            Exercise {index + 1} of {blocks.length}
            <span>
              <span
                style={{ width: `${((index + 1) / blocks.length) * 100}%` }}
              />
            </span>
          </div>
        )}
        {blocks.map((block, i) => {
          if (focused && block !== focused) return null;
          const o = block[0],
            grouped = block.length > 1;
          const onMaximize = focused ? undefined : () => focus(o.id);
          const actions = [
            {
              text: grouped ? "Edit superset" : "Create superset",
              action: () => setGroup(block),
            },
            { text: "Move up", action: () => shift(o, -1), disabled: i === 0 },
            {
              text: "Move down",
              action: () => shift(o, 1),
              disabled: i === blocks.length - 1,
            },
          ];
          return grouped ? (
            <SupersetCard
              key={`${w.id}-${o.superset_id}`}
              members={block}
              actions={actions}
              onMaximize={onMaximize}
            />
          ) : (
            <ExerciseCard
              key={o.id}
              o={o}
              actions={actions}
              onMaximize={onMaximize}
            />
          );
        })}
        {!visible.length && (
          <Empty>Quick Add an exercise to start logging sets.</Empty>
        )}
        <div
          className={
            focused ? "actions focus-actions" : "actions workout-actions"
          }
        >
          <button
            type="button"
            className={focused ? "text-link" : "btn primary"}
            onClick={() => setPick(true)}
          >
            <Plus />
            Quick Add
          </button>
          {(!focused || !last) && (
            <button
              type="button"
              className={focused ? "text-link" : "btn"}
              onClick={actions.finish}
            >
              <Check />
              Finish Workout
            </button>
          )}
          {!focused && (
            <button
              type="button"
              className="btn"
              onClick={() => void actions.delete(w)}
            >
              <Trash2 />
              Delete Workout
            </button>
          )}
        </div>
      </div>
      {focused && (
        <div className="focus-nav">
          {index > 0 && (
            <button
              type="button"
              className="btn icon"
              aria-label="Previous exercise"
              onClick={() => focus(blocks[index - 1][0].id)}
            >
              <ChevronLeft aria-hidden="true" />
            </button>
          )}
          {last ? (
            <button
              type="button"
              className="btn primary"
              onClick={actions.finish}
            >
              <Check /> Finish Workout
            </button>
          ) : (
            <button
              type="button"
              className="btn primary"
              onClick={() => focus(blocks[index + 1][0].id)}
            >
              Next exercise <ChevronRight aria-hidden="true" />
            </button>
          )}
        </div>
      )}
      {group && (
        <SupersetEditor
          initial={group}
          rows={visible}
          source="workout"
          onClose={() => setGroup(null)}
          onSave={(edit) =>
            run((f) => {
              if (f.local.active !== w.id)
                throw Error("This workout is no longer active.");
              applySupersetEdit(
                occurrences(f.data, w.id),
                group,
                edit,
                (member) => {
                  append(
                    f,
                    f.data.exercises[member.exercise_id],
                    true,
                    Date.now(),
                    member.id,
                  );
                  return f.data.occurrences[member.id];
                },
              );
              if (group.length === 1 && edit) {
                for (const member of edit.members) {
                  const section = f.local.sections[member.id];
                  if (section) delete section.supersetCollapsed;
                }
              }
            })
          }
        />
      )}
      {pick && (
        <Picker
          title="Quick Add"
          quick
          onClose={() => setPick(false)}
          onPick={async (e) => {
            if (
              await run((f) => {
                const id = append(f, f.data.exercises[e.id], true, Date.now());
                if (focused || !blocks.length) f.local.focusedOccurrence = id;
              })
            )
              setPick(false);
          }}
        />
      )}
    </>
  );
}
