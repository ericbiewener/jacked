import { Square, Timer } from "lucide-react";
import { Dialog } from "radix-ui";
import { useRef } from "react";
import { getSection, type SessionData, setId } from "../data/model";
import { clock, useUI } from "./shared";

function runningStopwatch({ data, local }: SessionData) {
  // A running draft can belong to a collapsed card or a different superset round after reload.
  for (const [id, section] of Object.entries({
    ...local.sections,
    ...local.pt,
  })) {
    const pt = local.pt?.[id]?.pt;
    const occurrence = pt?.occurrence ?? data.occurrences[id];
    if (
      !occurrence ||
      (!pt && occurrence.workout_id !== local.active) ||
      section.tracking !== "timed"
    )
      continue;
    for (const [number, row] of Object.entries(section.rows)) {
      if (row.stopwatchStartedAt === undefined) continue;
      const n = Number(number);
      const record = setId(id, n);
      if (!data.completed_sets[record])
        return {
          id,
          n,
          record,
          startedAt: row.stopwatchStartedAt,
          name: data.exercises[occurrence.exercise_id]?.name,
        };
    }
  }
}

export function Stopwatch() {
  const { s, now, run } = useUI();
  const opener = useRef<HTMLElement | null>(null);
  const timer = runningStopwatch(s);
  if (!timer) return null;
  const { id, n, record, startedAt } = timer;
  const seconds = (now - startedAt) / 1000;

  function stop() {
    const at = Date.now();
    void run((fresh) => {
      const draft = getSection(fresh, id)?.rows[n];
      if (
        draft?.stopwatchStartedAt !== startedAt ||
        fresh.data.completed_sets[record]
      )
        return;
      draft.amount = String(Math.max(1, Math.floor((at - startedAt) / 1000)));
      delete draft.stopwatchStartedAt;
    }, false);
  }

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) stop();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content
          className="stopwatch-screen"
          onOpenAutoFocus={() => {
            opener.current =
              document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null;
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            opener.current?.focus({ preventScroll: true });
          }}
        >
          <header>
            <Dialog.Description>
              <Timer size={18} aria-hidden="true" /> Set {n}
            </Dialog.Description>
            <Dialog.Title>{timer.name ?? "Stopwatch"}</Dialog.Title>
          </header>
          <div
            className="stopwatch-time"
            data-hours={seconds >= 3600 || undefined}
            role="timer"
            aria-label="Stopwatch elapsed time"
          >
            {clock(seconds)}
          </div>
          <button
            type="button"
            className="btn primary stopwatch-stop"
            onClick={stop}
          >
            <Square size={18} fill="currentColor" aria-hidden="true" /> Stop
            stopwatch
          </button>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
