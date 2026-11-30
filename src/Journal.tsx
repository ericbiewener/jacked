import {
  AlertCircle,
  CloudCheck,
  CloudOff,
  Dumbbell,
  HardDrive,
  History,
  Layers,
  LibraryBig,
  RefreshCw,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useReducer, useState } from "react";
import type { Account } from "./App";
import { Brand } from "./components/Brand";
import { type FinishPrompt, FinishWorkout } from "./components/FinishWorkout";
import { ExerciseDetail, Library } from "./components/Library";
import { Routines } from "./components/Routines";
import { Settings } from "./components/Settings";
import { StartupScreen } from "./components/StartupScreen";
import { Context, Modal } from "./components/shared";
import { Saved, TimerBar, WorkoutView } from "./components/Workout";
import { diff } from "./data/merge";
import type { Page } from "./data/model";
import { JournalStore, type Snapshot } from "./data/store";
import { permission, unlockAudio, useDevice } from "./device";

const tabs = [
  { name: "Workout", short: "Workout", icon: Dumbbell },
  { name: "Routines", short: "Routines", icon: Layers },
  { name: "Exercises", short: "Exercises", icon: LibraryBig },
  { name: "Saved workouts", short: "Saved", icon: History },
  { name: "Settings", short: "Settings", icon: SlidersHorizontal },
] as const;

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
    [detail, setDetail] = useState<string | null>(null),
    [perm, setPerm] = useState(permission);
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
  const open = useCallback(() => {
    error("");
    void store
      .open()
      .then(() => {
        if (new URLSearchParams(location.search).has("workout")) {
          nav("Workout");
          history.replaceState(null, "", "/");
        }
      })
      .catch((e) => error(e.message));
  }, [store, nav]);
  useEffect(() => {
    const unsub = store.listen(refresh);
    open();
    const retry = () => {
        refresh();
        store.schedule();
      },
      visibility = () => {
        if (document.visibilityState === "visible") {
          setNow(Date.now());
          setPerm(permission());
          retry();
        }
      };
    const openWorkout = (event: MessageEvent) => {
      if (event.data?.type === "open-workout") nav("Workout");
    };
    window.addEventListener("online", retry);
    window.addEventListener("offline", refresh);
    document.addEventListener("visibilitychange", visibility);
    navigator.serviceWorker?.addEventListener("message", openWorkout);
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
      window.removeEventListener("offline", refresh);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pointerdown", unlockAudio);
      window.removeEventListener("keydown", unlockAudio);
      navigator.serviceWorker?.removeEventListener("message", openWorkout);
    };
  }, [store, nav, open]);
  const s = store.snapshot;
  useDevice(s, store, now, perm);
  const pending = useMemo(
    () => (s && !account.demo ? diff(s.base, s.data).count : 0),
    [s, account.demo],
  );
  if (!s)
    return (
      <StartupScreen
        message="Opening the journal on this device…"
        error={notice}
        onRetry={open}
      />
    );
  const page = s.local.page,
    status = account.demo
      ? "Local demo"
      : s.conflicts.length
        ? "Review sync conflicts"
        : store.message
          ? "Sync needs attention"
          : !navigator.onLine
            ? "Offline"
            : store.busy || !store.refreshed
              ? "Syncing…"
              : pending
                ? `${pending} pending`
                : "Synced";
  const StatusIcon = account.demo
    ? HardDrive
    : store.message || s.conflicts.length
      ? AlertCircle
      : !navigator.onLine
        ? CloudOff
        : pending || store.busy
          ? RefreshCw
          : CloudCheck;
  return (
    <Context.Provider
      value={{
        s,
        store,
        now,
        run,
        ask,
        askToFinish,
        detail: setDetail,
        demo: account.demo,
        error,
        signOut,
      }}
    >
      <div className="layout">
        <header className="app-header">
          <Brand />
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
          <button
            type="button"
            className="status"
            onClick={() => nav("Settings")}
          >
            <StatusIcon size={16} />
            {status}
          </button>
        </header>
        <main className="main">
          <div className="page-heading">
            <div>
              <p>
                {new Date(now).toLocaleDateString(undefined, {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                })}
              </p>
              <h1>{page === "Workout" ? "Workout log" : page}</h1>
            </div>
            <div className="journal-account">
              <span className="avatar" aria-hidden="true">
                {account.demo ? "D" : account.label[0]?.toUpperCase()}
              </span>
              <span>{account.demo ? "Demo journal" : account.label}</span>
            </div>
          </div>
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
            <WorkoutView />
          ) : page === "Exercises" ? (
            <Library />
          ) : page === "Routines" ? (
            <Routines />
          ) : page === "Saved workouts" ? (
            <Saved />
          ) : (
            <Settings
              permission={perm}
              requestPermission={async () => {
                try {
                  setPerm(await Notification.requestPermission());
                } catch (e) {
                  error((e as Error).message);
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
              aria-current={page === t.name ? "page" : undefined}
              onClick={() => nav(t.name)}
            >
              <t.icon />
              <span>{t.short}</span>
            </button>
          ))}
        </nav>
        <TimerBar />
        {detail && (
          <ExerciseDetail id={detail} onClose={() => setDetail(null)} />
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
