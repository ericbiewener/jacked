import { Dumbbell, Ellipsis, Search, X } from "lucide-react";
import { Dialog, DropdownMenu } from "radix-ui";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useState,
} from "react";
import { type Exercise, runningRestTimer } from "../data/model";
import { matchesExercise, muscleGroups } from "../data/muscle-groups";
import { imageBlob, type JournalStore, type Snapshot } from "../data/store";
import type { FinishPrompt } from "./FinishWorkout";
export interface UI {
  s: Snapshot;
  store: JournalStore;
  now: number;
  run: (fn: (s: Snapshot) => void, sync?: boolean) => Promise<boolean>;
  error: (text: string) => void;
  ask: (title: string, description: string, action: string) => Promise<boolean>;
  askToFinish: (prompt: FinishPrompt) => void;
  detail: (id: string, machineId?: string | null) => void;
  demo: boolean;
  signOut: () => void;
}
export const Context = createContext<UI | null>(null);
export const useUI = () => {
  const ui = useContext(Context);
  if (!ui) throw Error("Journal unavailable");
  return ui;
};
export function Modal({
  title,
  children,
  onClose,
  description,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  description?: string;
}) {
  const ui = useContext(Context),
    timer = ui && runningRestTimer(ui.s.local.timer, ui.now);
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content
          className="modal"
          {...(description ? {} : { "aria-describedby": undefined })}
        >
          <div className="modal-top">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close asChild>
              <button type="button" className="icon" aria-label="Close dialog">
                <X />
              </button>
            </Dialog.Close>
          </div>
          {timer && ui && (
            <div className="modal-timer" role="timer">
              Rest · {clock(Math.ceil((timer.end - ui.now) / 1000))}
            </div>
          )}
          {description && (
            <Dialog.Description>{description}</Dialog.Description>
          )}
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function Menu({
  label,
  items,
}: {
  label: string;
  items: { text: string; action: () => void; disabled?: boolean }[];
}) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button type="button" className="icon" aria-label={label}>
          <Ellipsis />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={4} className="menu">
          {items.map((i) => (
            <DropdownMenu.Item
              key={i.text}
              disabled={i.disabled}
              onSelect={i.action}
            >
              {i.text}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
export function Thumbnail({ exercise }: { exercise: Exercise }) {
  const { s } = useUI(),
    [url, setUrl] = useState("");
  useEffect(() => {
    let live = true,
      object = "";
    setUrl("");
    if (exercise.image_path)
      void imageBlob(s.owner, exercise.image_path)
        .then((blob) => {
          if (live && blob) {
            object = URL.createObjectURL(blob);
            setUrl(object);
          }
        })
        .catch(() => {});
    return () => {
      live = false;
      if (object) URL.revokeObjectURL(object);
    };
  }, [exercise.image_path, s.owner]);
  return (
    <span className="thumbnail">
      {url ? <img src={url} alt="" /> : <Dumbbell size={21} />}
    </span>
  );
}
export function SearchBox({
  value,
  onChange,
  placeholder,
  label = placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  label?: string;
}) {
  return (
    <label className="search">
      <Search size={18} />
      <input
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
export function MuscleTags({ exercise }: { exercise: Exercise }) {
  const groups = exercise.muscle_groups;
  if (!groups) return null;
  return (
    <small className="muscle-tags">
      {muscleGroups
        .filter((g) => groups & g.bit)
        .map((g) => g.name)
        .join(" · ")}
    </small>
  );
}

export function MuscleFilter({
  exercises,
  value,
  onChange,
}: {
  exercises: Exercise[];
  value: number;
  onChange: (bit: number) => void;
}) {
  // Leave the active filter visible even if its last exercise was just edited.
  const used = exercises.reduce(
    (mask, e) => mask | (e.muscle_groups ?? 0),
    value,
  );
  if (!used) return null;
  return (
    <fieldset className="muscle-filter" aria-label="Filter by muscle group">
      <button type="button" aria-pressed={!value} onClick={() => onChange(0)}>
        All
      </button>
      {muscleGroups
        .filter((g) => used & g.bit)
        .map(({ name, bit }) => (
          <button
            key={bit}
            type="button"
            aria-pressed={bit === value}
            onClick={() => onChange(bit === value ? 0 : bit)}
          >
            {name}
          </button>
        ))}
    </fieldset>
  );
}

export function Picker({
  title,
  onPick,
  onClose,
  quick = false,
}: {
  title: string;
  onPick: (e: Exercise) => void;
  onClose: () => void;
  quick?: boolean;
}) {
  const { s } = useUI();
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState(0);
  const available = Object.values(s.data.exercises).filter((e) => !e.archived);
  const all = available
    .filter((e) => matchesExercise(e, query, group))
    .sort(
      (a, b) =>
        (quick ? (b.quick_added_at ?? 0) - (a.quick_added_at ?? 0) : 0) ||
        a.name.localeCompare(b.name),
    );
  return (
    <Modal title={title} onClose={onClose}>
      <SearchBox
        value={query}
        onChange={setQuery}
        placeholder="Search exercises"
      />
      <MuscleFilter exercises={available} value={group} onChange={setGroup} />
      <div className="pick-list">
        {all.map((e) => (
          <button
            type="button"
            className="pick"
            key={e.id}
            onClick={() => onPick(e)}
          >
            <Thumbnail exercise={e} />
            <span>
              <strong>{e.name}</strong>
              <small>{e.tracking === "reps" ? "Repetitions" : "Timed"}</small>
              <MuscleTags exercise={e} />
            </span>
            <span className="plus">+</span>
          </button>
        ))}
        {!all.length && (
          <p className="empty">
            {query || group
              ? "No matching exercises."
              : "Add an exercise to your library first."}
          </p>
        )}
      </div>
    </Modal>
  );
}
export function clock(seconds: number) {
  const n = Math.max(0, Math.floor(seconds)),
    h = Math.floor(n / 3600),
    m = Math.floor(n / 60) % 60;
  return (
    (h ? `${h}:${String(m).padStart(2, "0")}` : String(m)) +
    ":" +
    String(n % 60).padStart(2, "0")
  );
}
export const dateLabel = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
export const timeLabel = (ms: number) =>
  new Date(ms).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
