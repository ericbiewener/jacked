import {
  Dumbbell,
  HeartPulse,
  History,
  Layers,
  LibraryBig,
  Plus,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useReducer, useState } from "react";
import type { Account } from "./App";
import { BrandMark } from "./components/Brand";
import { type FinishPrompt, FinishWorkout } from "./components/FinishWorkout";
import { ExerciseDetail, ExerciseEditor, Library } from "./components/Library";
import { PhysicalTherapy } from "./components/PhysicalTherapy";
import { RoutineEditor, Routines } from "./components/Routines";
import { Settings } from "./components/Settings";
import { StartupScreen } from "./components/StartupScreen";
import { Stopwatch } from "./components/Stopwatch";
import { Context, Modal } from "./components/shared";
import { Saved, TimerBar, WorkoutView } from "./components/Workout";
import { WorkoutSchedule } from "./components/WorkoutSchedule";
import { useWorkoutActions } from "./components/workout-actions";
import type { Page } from "./data/model";
import { JournalStore, type Snapshot } from "./data/store";
import {
  type DevicePermissions,
  devicePermissions,
  unlockAudio,
  useDevice,
} from "./device";

const tabs = [
  { name: "Workout", short: "Workout", icon: Dumbbell },
  { name: "PT", short: "PT", icon: HeartPulse },
  { name: "Routines", short: "Routines", icon: Layers },
  { name: "Exercises", short: "Exercises", icon: LibraryBig },
  { name: "Saved workouts", short: "Saved", icon: History },
  { name: "Settings", short: "Settings", icon: SlidersHorizontal },
] as const;

function HeaderAddButton({
  page,
}: {
  page: "Exercises" | "Routines" | "Workout";
}) {
  const [creating, setCreating] = useState(false);
  const actions = useWorkoutActions();
  const label = {
    Exercises: "New exercise",
    Routines: "New routine",
    Workout: "Start empty workout",
  }[page];
  return (
    <>
      <button
        type="button"
        className="btn primary icon"
        aria-label={label}
        title={label}
        onClick={() => {
          if (page === "Workout") actions.start(null);
          else setCreating(true);
        }}
      >
        <Plus aria-hidden="true" />
      </button>
      {creating && page === "Exercises" && (
        <ExerciseEditor onClose={() => setCreating(false)} />
      )}
      {creating && page === "Routines" && (
        <RoutineEditor onClose={() => setCreating(false)} />
      )}
    </>
  );
}

function trackMobileSelection(button: HTMLButtonElement | null) {
  const nav = button?.parentElement;
  if (!button || !nav) return;

  const positionOval = () => {
    if (!button.offsetWidth) return;
    nav.style.setProperty("--selection-left", `${button.offsetLeft}px`);
    nav.style.setProperty("--selection-width", `${button.offsetWidth}px`);
  };

  positionOval();
  const observer = new ResizeObserver(positionOval);
  observer.observe(nav);
  observer.observe(button);
  return () => observer.disconnect();
}

export default function Journal({
  account,
  signOut,
}: {
  account: Account;
  signOut: () => void;
}) {
  const store = useMemo(
    () => new JournalStore(account.id, account.demo),
    [account.id, account.demo],
  );
  const [, refresh] = useReducer((n) => n + 1, 0),
    [now, setNow] = useState(Date.now),
    [notice, error] = useState(""),
    [detail, setDetail] = useState<{
      id: string;
      machineId?: string | null;
    } | null>(null),
    [perm, setPerm] = useState<DevicePermissions>({ display: "checking" });
  const [question, setQuestion] = useState<{
    title: string;
    description: string;
    action: string;
    answer: (b: boolean) => void;
  } | null>(null);
  const [finishPrompt, askToFinish] = useState<FinishPrompt | null>(null);
  const closeFinish = useCallback(() => askToFinish(null), []);
  const ask = useCallback(
    (title: string, description: string, action: string) =>
      new Promise<boolean>((answer) =>
        setQuestion({ title, description, action, answer }),
      ),
    [],
  );
  const run = useCallback(
    async (fn: (s: Snapshot) => void, sync = true) => {
      try {
        await store.update(fn, sync);
        return true;
      } catch (e) {
        error((e as Error).message);
        return false;
      }
    },
    [store],
  );
  const nav = useCallback(
    (page: Page) => {
      setDetail(null);
      void run((f) => {
        f.local.page = page;
      }, false);
      window.scrollTo(0, 0);
    },
    [run],
  );
  const openRequestedPage = useCallback(() => {
    if (!store.snapshot) return;
    const query = new URLSearchParams(location.search);
    if (!query.has("pt") && !query.has("workout")) return;
    nav(query.has("pt") ? "PT" : "Workout");
    history.replaceState(null, "", "/");
  }, [store, nav]);
  const open = useCallback(() => {
    error("");
    void store
      .open()
      .then(openRequestedPage)
      .catch((e) => error(e.message));
  }, [store, openRequestedPage]);
  useEffect(() => {
    const unsub = store.listen(refresh);
    open();
    const refreshPermission = () => {
      void devicePermissions()
        .then(setPerm)
        .catch(() => setPerm({ display: "unavailable" }));
    };
    refreshPermission();
    const retry = () => {
        refresh();
        store.schedule();
      },
      visibility = () => {
        if (document.visibilityState === "visible") {
          setNow(Date.now());
          refreshPermission();
          retry();
        }
      };
    const openNotification = (event: MessageEvent) => {
      if (event.data?.type === "open-workout") nav("Workout");
      if (event.data?.type === "open-pt") nav("PT");
    };
    window.addEventListener("online", retry);
    window.addEventListener("open-notification", openRequestedPage);
    window.addEventListener("offline", refresh);
    document.addEventListener("visibilitychange", visibility);
    navigator.serviceWorker?.addEventListener("message", openNotification);
    window.addEventListener("pointerdown", unlockAudio, { once: true });
    window.addEventListener("keydown", unlockAudio, { once: true });
    const clock = setInterval(() => setNow(Date.now()), 500),
      poll = setInterval(() => store.schedule(), 25000);
    return () => {
      clearInterval(clock);
      clearInterval(poll);
      store.close();
      unsub();
      window.removeEventListener("online", retry);
      window.removeEventListener("open-notification", openRequestedPage);
      window.removeEventListener("offline", refresh);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pointerdown", unlockAudio);
      window.removeEventListener("keydown", unlockAudio);
      navigator.serviceWorker?.removeEventListener("message", openNotification);
    };
  }, [store, nav, open, openRequestedPage]);
  const s = store.snapshot;
  useDevice(s, store, now, perm);
  if (!s)
    return (
      <StartupScreen
        message="Opening the journal on this device…"
        error={notice}
        onRetry={open}
      />
    );
  const page = s.local.page;
  const activeWorkout = s.local.active && s.data.workouts[s.local.active];
  return (
    <Context.Provider
      value={{
        s,
        store,
        now,
        run,
        ask,
        askToFinish,
        detail: (id, machineId) => setDetail({ id, machineId }),
        demo: account.demo,
        error,
        signOut,
      }}
    >
      <div className="layout">
        <header className="app-header">
          <h1 className="brand">
            <BrandMark />
            {page === "Workout"
              ? "Workout log"
              : page === "PT"
                ? "Physical therapy"
                : page}
          </h1>
          <nav className="desktop-nav" aria-label="Main navigation">
            {tabs.map((t) => (
              <button
                type="button"
                key={t.name}
                aria-current={page === t.name ? "page" : undefined}
                onClick={() => nav(t.name)}
              >
                <t.icon />
                {t.name}
              </button>
            ))}
          </nav>
          <div className="inline">
            <span className="journal-account">
              {account.demo ? "Demo journal" : account.label}
            </span>
            {(page === "Exercises" ||
              page === "Routines" ||
              (page === "Workout" && !activeWorkout)) && (
              <HeaderAddButton key={page} page={page} />
            )}
          </div>
        </header>
        <main className="main">
          {(s.conflicts.length > 0 || store.message) && page !== "Settings" && (
            <button
              type="button"
              className="warning notice-link"
              onClick={() => nav("Settings")}
            >
              {s.conflicts.length
                ? "Resolve conflicting changes in Settings."
                : `${store.message} · Review sync`}
            </button>
          )}
          {page === "Workout" ? (
            <div className="workout-log">
              {!activeWorkout && <WorkoutSchedule />}
              <div className="workout-content">
                <WorkoutView />
              </div>
            </div>
          ) : page === "PT" ? (
            <PhysicalTherapy />
          ) : page === "Exercises" ? (
            <Library />
          ) : page === "Routines" ? (
            <Routines />
          ) : page === "Saved workouts" ? (
            <Saved />
          ) : (
            <Settings
              permission={perm.display}
              ptPermission={perm.ptDisplay ?? perm.display}
              exactAlarms={perm.exactAlarms}
              requestPermission={async () => {
                try {
                  const result = await devicePermissions(true);
                  setPerm(result);
                  return (result.ptDisplay ?? result.display) === "granted";
                } catch (e) {
                  error((e as Error).message);
                  return false;
                }
              }}
            />
          )}
        </main>
        <nav className="mobile-nav" aria-label="Mobile navigation">
          {tabs.map((t) => (
            <button
              type="button"
              key={t.name}
              ref={page === t.name ? trackMobileSelection : undefined}
              aria-label={t.short}
              aria-current={page === t.name ? "page" : undefined}
              onClick={() => nav(t.name)}
            >
              <t.icon aria-hidden="true" />
            </button>
          ))}
        </nav>
        <TimerBar />
        <Stopwatch />
        {detail && (
          <ExerciseDetail {...detail} onClose={() => setDetail(null)} />
        )}
        {finishPrompt && (
          <FinishWorkout
            key={finishPrompt.workoutId}
            prompt={finishPrompt}
            onClose={closeFinish}
          />
        )}
        {question && (
          <Modal
            title={question.title}
            description={question.description}
            onClose={() => {
              question.answer(false);
              setQuestion(null);
            }}
          >
            <div className="actions end">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  question.answer(false);
                  setQuestion(null);
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  question.answer(true);
                  setQuestion(null);
                }}
              >
                {question.action}
              </button>
            </div>
          </Modal>
        )}
        {notice && (
          <div className="toast" role="alert">
            {notice}
            <button
              type="button"
              aria-label="Dismiss message"
              className="icon"
              onClick={() => error("")}
            >
              <X />
            </button>
          </div>
        )}
      </div>
    </Context.Provider>
  );
}
