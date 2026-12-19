import { Archive, History, Pencil, Trash2, Video } from "lucide-react";
import { Switch } from "radix-ui";
import { type FormEvent, useState } from "react";
import {
  type MachineOption,
  machinesFor,
  saveMachines,
  validateMachines,
} from "../data/machines";
import {
  displayWeight,
  type Exercise,
  kilograms,
  newExercise,
  occurrences,
  prefs,
  refreshMachines,
  type SetRecord,
  sets,
  undo,
  validWeight,
  whole,
} from "../data/model";
import {
  matchesExercise,
  mergeMuscleGroups,
  muscleGroups,
} from "../data/muscle-groups";
import { ptScheduleLabel } from "../data/pt";
import { weekdays } from "../data/schedule";
import { saveImage } from "../data/store";
import { MachineEditor, MachineSegments } from "./Machines";
import {
  dateLabel,
  Empty,
  Modal,
  MuscleFilter,
  MuscleTags,
  SearchBox,
  Thumbnail,
  timeLabel,
  useUI,
} from "./shared";

export function EditSet({
  record,
  onClose,
}: {
  record: SetRecord;
  onClose: () => void;
}) {
  const { s, run } = useUI(),
    unit = prefs(s).unit;
  const original = displayWeight(record.weight_kg, unit);
  const occurrence = s.data.occurrences[record.occurrence_id];
  const machines = machinesFor(s.data, occurrence?.exercise_id, true).filter(
    (m) => !m.archived || m.id === record.machine_id,
  );
  const [weight, setWeight] = useState(original),
    [machine, setMachine] = useState(record.machine_id ?? null),
    [amount, setAmount] = useState(String(record.amount)),
    [error, setError] = useState("");
  async function save(e: FormEvent) {
    e.preventDefault();
    if ((weight.trim() && !validWeight(weight)) || !whole(amount)) {
      setError("Enter a nonnegative weight and a positive whole number.");
      return;
    }
    if (
      await run((f) => {
        const r = f.data.completed_sets[record.id];
        if (!r) throw Error("This set has been removed.");
        if (machine !== (record.machine_id ?? null)) r.machine_id = machine;
        if (weight !== original) r.weight_kg = kilograms(Number(weight), unit);
        if (amount !== String(record.amount)) r.amount = Number(amount);
      })
    )
      onClose();
  }
  return (
    <Modal title={`Correct set ${record.set_number}`} onClose={onClose}>
      <form onSubmit={save}>
        {!!machines.length && (
          <MachineSegments
            label="Machine for recorded set"
            options={[...machines.map((m) => m.id), null]}
            selected={machine}
            onSelect={setMachine}
          />
        )}
        <label>
          Weight ({unit})
          <input
            inputMode="decimal"
            placeholder="0"
            value={weight}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setWeight(e.target.value)}
          />
        </label>
        <label>
          {record.tracking === "timed" ? "Duration (seconds)" : "Reps"}
          <input
            required
            inputMode="numeric"
            value={amount}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setAmount(e.target.value)}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button type="submit" className="btn primary">
          Save correction
        </button>
      </form>
    </Modal>
  );
}
export function ExerciseEditor({
  exercise,
  onClose,
}: {
  exercise?: Exercise;
  onClose: () => void;
}) {
  const { s, run } = useUI();
  const [initial] = useState<Exercise>(() =>
    exercise
      ? {
          ...exercise,
          subtitle: exercise.subtitle ?? null,
          muscle_groups: exercise.muscle_groups ?? null,
          pt_weekdays: exercise.pt_weekdays ?? null,
        }
      : newExercise(""),
  );
  const [e, set] = useState(initial);
  const [initialMachines] = useState(() => machinesFor(s.data, initial.id));
  const [machines, setMachines] = useState<MachineOption[]>(initialMachines);
  const [rest, setRest] = useState(String(e.rest_seconds ?? "")),
    [file, setFile] = useState<File | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const edit = <K extends keyof Exercise>(k: K, v: Exercise[K]) =>
    set({ ...e, [k]: v });
  async function save(event: FormEvent) {
    event.preventDefault();
    const machineError = validateMachines(machines);
    if (machineError) {
      setError(machineError);
      return;
    }
    if (
      !e.name.trim() ||
      (rest !== "" && !whole(rest, 0)) ||
      (e.demo_url && !/^https?:\/\//i.test(e.demo_url))
    ) {
      setError("Check the name, rest duration, and video URL.");
      return;
    }
    if (
      file &&
      (!["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
        file.size > 5242880)
    ) {
      setError("Choose a JPG, PNG or WebP up to 5 MB.");
      return;
    }
    setBusy(true);
    try {
      let path = e.image_path;
      if (file) {
        path = `${s.owner}/${crypto.randomUUID()}`;
        await saveImage(path, file);
      }
      const edited = {
        ...e,
        name: e.name.trim(),
        subtitle: e.subtitle?.trim() || null,
        demo_url: e.demo_url.trim(),
        rest_seconds: rest === "" ? null : Number(rest),
        image_path: path,
      };
      if (
        await run((f) => {
          const current = f.data.exercises[e.id];
          if (exercise && current) {
            for (const key of Object.keys(edited) as (keyof Exercise)[]) {
              if (edited[key] === initial[key]) continue;
              if (key === "muscle_groups")
                current[key] = mergeMuscleGroups(
                  initial[key],
                  edited[key],
                  current[key],
                );
              else Object.assign(current, { [key]: edited[key] });
            }
          } else f.data.exercises[e.id] = edited;
          if (machines !== initialMachines) {
            saveMachines(f.data, e.id, initialMachines, machines);
            refreshMachines(f);
          }
        })
      )
        onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={exercise ? "Edit exercise" : "New exercise"}
      onClose={onClose}
    >
      <form className="exercise-editor" onSubmit={save}>
        <label>
          Name
          <input
            required
            value={e.name}
            onChange={(v) => edit("name", v.target.value)}
            placeholder="e.g. Bench press"
          />
        </label>
        <label>
          Subtitle
          <input
            value={e.subtitle ?? ""}
            onChange={(v) => edit("subtitle", v.target.value)}
            placeholder="e.g. Incline bench, neutral grip"
          />
        </label>
        <fieldset className="tracking-field">
          <legend>Tracking type</legend>
          <div className="seg">
            <button
              type="button"
              aria-pressed={e.tracking === "reps"}
              onClick={() => edit("tracking", "reps")}
            >
              Repetitions
            </button>
            <button
              type="button"
              aria-pressed={e.tracking === "timed"}
              onClick={() => edit("tracking", "timed")}
            >
              Timed (seconds)
            </button>
          </div>
        </fieldset>
        <MachineEditor options={machines} onChange={setMachines} />
        <fieldset className="tracking-field">
          <legend>Muscle groups</legend>
          <div className="muscle-options">
            {muscleGroups.map(({ name, bit }) => (
              <button
                key={bit}
                type="button"
                aria-pressed={!!((e.muscle_groups ?? 0) & bit)}
                onClick={() =>
                  edit("muscle_groups", (e.muscle_groups ?? 0) ^ bit || null)
                }
              >
                {name}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="pt-schedule">
          <div className="split">
            <label htmlFor="pt-enabled">Physical therapy (PT)</label>
            <Switch.Root
              id="pt-enabled"
              className="switch"
              checked={e.pt_weekdays != null}
              onCheckedChange={(checked) =>
                edit("pt_weekdays", checked ? 0 : null)
              }
            >
              <Switch.Thumb />
            </Switch.Root>
          </div>
          {e.pt_weekdays != null && (
            <fieldset className="tracking-field">
              <legend>Repeat</legend>
              <div className="pt-days">
                <button
                  type="button"
                  aria-pressed={e.pt_weekdays === 0}
                  onClick={() => edit("pt_weekdays", 0)}
                >
                  Every day
                </button>
                {weekdays.map((name, day) => {
                  const days = e.pt_weekdays ?? 0;
                  const bit = 1 << day;
                  return (
                    <button
                      key={name}
                      type="button"
                      aria-label={name}
                      aria-pressed={!!(days & bit)}
                      onClick={() => edit("pt_weekdays", days ^ bit)}
                    >
                      {name.slice(0, 3)}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          )}
        </div>
        <label>
          Notes
          <textarea
            value={e.notes}
            onChange={(v) => edit("notes", v.target.value)}
            placeholder="Setup, grip or form cues"
          />
        </label>
        <label>
          Rest override (seconds)
          <input
            inputMode="numeric"
            value={rest}
            onChange={(v) => setRest(v.target.value)}
            placeholder={`Use default · ${prefs(s).rest_seconds}s`}
          />
        </label>
        <label>
          Demo video URL
          <input
            type="url"
            value={e.demo_url}
            onChange={(v) => edit("demo_url", v.target.value)}
            placeholder="https://"
          />
        </label>
        <label>
          Exercise image
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(v) => setFile(v.target.files?.[0] ?? null)}
          />
        </label>
        {e.image_path && (
          <button
            type="button"
            className="text-link"
            onClick={() => edit("image_path", "")}
          >
            Remove current image
          </button>
        )}
        {error && (
          <p className="warning" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn primary" disabled={busy}>
          Save exercise
        </button>
      </form>
    </Modal>
  );
}
export function Library() {
  const { s, detail } = useUI();
  const [q, setQ] = useState(""),
    [group, setGroup] = useState(0),
    [arch, setArch] = useState(false);
  const available = Object.values(s.data.exercises).filter(
    (e) => e.archived === arch,
  );
  const list = available
    .filter((e) => matchesExercise(e, q, group))
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <>
      <div className="filters">
        <SearchBox
          value={q}
          onChange={setQ}
          placeholder="Search"
          label="Search exercises"
        />
        <button
          type="button"
          className="icon archive-filter"
          aria-label="Show archived exercises"
          title="Show archived exercises"
          aria-pressed={arch}
          onClick={() => setArch((pressed) => !pressed)}
        >
          <Archive aria-hidden="true" />
        </button>
      </div>
      <MuscleFilter exercises={available} value={group} onChange={setGroup} />
      <div className="panel">
        {list.map((e) => (
          <button
            type="button"
            className="pick"
            key={e.id}
            onClick={() => detail(e.id)}
          >
            <Thumbnail exercise={e} />
            <span>
              <strong>{e.name}</strong>
              <small>
                {e.tracking === "timed" ? "Timed" : "Repetitions"}
                {e.pt_weekdays != null &&
                  ` · PT · ${ptScheduleLabel(e.pt_weekdays)}`}
              </small>
              <MuscleTags exercise={e} />
            </span>
          </button>
        ))}
        {!list.length && (
          <Empty>
            {q || group
              ? "No matches."
              : arch
                ? "No archived exercises."
                : "Create an exercise to start building your library."}
          </Empty>
        )}
      </div>
    </>
  );
}
export function ExerciseDetail({
  id,
  machineId,
  onClose,
}: {
  id: string;
  machineId?: string | null;
  onClose: () => void;
}) {
  const { s, run, ask } = useUI(),
    e = s.data.exercises[id],
    unit = prefs(s).unit;
  const [edit, setEdit] = useState(false),
    [machine, setMachine] = useState(machineId),
    [correct, setCorrect] = useState<SetRecord | null>(null);
  if (!e) return null;
  const records = Object.values(s.data.completed_sets).filter(
    (r) => s.data.occurrences[r.occurrence_id].exercise_id === id,
  );
  const recorded = new Set(records.map((r) => r.machine_id ?? null));
  const machines: (string | null)[] = machinesFor(s.data, id, true)
    .filter((m) => !m.archived || recorded.has(m.id))
    .map((m) => m.id);
  if (machines.length && recorded.has(null)) machines.push(null);
  const latestRecord = records.sort(
    (a, b) => b.completed_at - a.completed_at,
  )[0];
  const selected =
    machine !== undefined && machines.includes(machine)
      ? machine
      : latestRecord
        ? (latestRecord.machine_id ?? null)
        : (machines[0] ?? null);
  const history = Object.values(s.data.workouts)
    .sort((a, b) => b.started_at - a.started_at)
    .map((w) => ({
      w,
      occ: occurrences(s.data, w.id)
        .map((o, i) => ({ o, pos: i + 1 }))
        .filter(({ o }) => o.exercise_id === id)
        .map((v) => ({
          ...v,
          rows: sets(s.data, v.o.id).filter(
            (r) => (r.machine_id ?? null) === selected,
          ),
        }))
        .filter((v) => v.rows.length),
    }))
    .filter((v) => v.occ.length);
  const latest = history[0];
  const lastSets = latest?.occ.flatMap(({ rows }) => rows) ?? [];
  const heaviest = lastSets.reduce(
    (max, set) => Math.max(max, set.weight_kg),
    0,
  );
  const sessionLabel =
    latest?.w.id === s.local.active ? "This session" : "Last session";
  return (
    <Modal title={e.name} onClose={onClose}>
      <div className="detail-summary">
        <Thumbnail exercise={e} />
        <span>
          {e.archived ? "Archived · " : ""}
          {e.tracking === "reps" ? "Repetitions" : "Timed"} ·{" "}
          {e.rest_seconds ?? prefs(s).rest_seconds}s rest
          {e.pt_weekdays != null && (
            <small>PT · {ptScheduleLabel(e.pt_weekdays)}</small>
          )}
          <MuscleTags exercise={e} />
        </span>
      </div>
      {e.notes && <p className="notes">{e.notes}</p>}
      {e.demo_url && (
        <a
          className="text-link inline"
          href={e.demo_url}
          target="_blank"
          rel="noreferrer"
        >
          <Video />
          Watch demo
        </a>
      )}
      <div className="actions">
        <button type="button" className="btn" onClick={() => setEdit(true)}>
          <Pencil />
          Edit exercise
        </button>
        <button
          type="button"
          className="btn"
          onClick={async () => {
            if (
              e.archived ||
              (await ask(
                "Archive exercise?",
                "Its history will stay available. New workouts will skip this exercise.",
                "Archive",
              ))
            )
              await run((f) => {
                f.data.exercises[id].archived = !e.archived;
              });
          }}
        >
          <Archive />
          {e.archived ? "Restore" : "Archive"}
        </button>
      </div>
      <MachineSegments
        label="Machine history"
        options={machines}
        selected={selected}
        onSelect={setMachine}
      />
      {latest && (
        <section
          className="last-session"
          aria-label={`${sessionLabel} summary`}
        >
          <div className="split">
            <h3 className="eyebrow">{sessionLabel}</h3>
            <span>{dateLabel(latest.w.started_at)}</span>
          </div>
          <div className="split">
            <div>
              <strong>
                {displayWeight(heaviest, unit)} <small>{unit}</small>
              </strong>
              <span>Heaviest set</span>
            </div>
            <span className="set-count">
              {lastSets.length} {lastSets.length === 1 ? "set" : "sets"}
            </span>
          </div>
        </section>
      )}
      <h3 className="subhead">
        <History />
        Performance history
      </h3>
      {!history.length && <Empty>No completed sets yet.</Empty>}
      {history.map(({ w, occ }) => (
        <section className="history" key={w.id}>
          <h4>{w.name}</h4>
          <small>
            {dateLabel(w.started_at)} · {timeLabel(w.started_at)}
          </small>
          {occ.map(({ o, pos, rows }) => (
            <div key={o.id}>
              <div className="eyebrow">Exercise {pos}</div>
              {rows.map((r) => (
                <div className="record" key={r.id}>
                  <span>
                    Set {r.set_number}
                    <small>{timeLabel(r.completed_at)}</small>
                  </span>
                  <strong>
                    {displayWeight(r.weight_kg, unit)} {unit} × {r.amount}{" "}
                    {r.tracking === "reps" ? "reps" : "s"}
                  </strong>
                  <button
                    type="button"
                    className="icon"
                    aria-label={`Correct set ${r.set_number}`}
                    onClick={() => setCorrect(r)}
                  >
                    <Pencil />
                  </button>
                  <button
                    type="button"
                    className="icon"
                    aria-label={`Delete set ${r.set_number}`}
                    onClick={async () => {
                      if (
                        await ask(
                          "Delete recorded set?",
                          "This removes the set from workout history and future suggestions.",
                          "Delete set",
                        )
                      )
                        await run((f) => undo(f, r.id));
                    }}
                  >
                    <Trash2 />
                  </button>
                </div>
              ))}
            </div>
          ))}
        </section>
      ))}
      {edit && <ExerciseEditor exercise={e} onClose={() => setEdit(false)} />}{" "}
      {correct && <EditSet record={correct} onClose={() => setCorrect(null)} />}
    </Modal>
  );
}
