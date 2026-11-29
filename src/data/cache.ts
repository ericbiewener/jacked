import { type DBSchema, type IDBPTransaction, openDB } from "idb";
import type { Snapshot } from "./store";

interface Cache extends DBSchema {
  journals: { key: string; value: Snapshot };
  images: { key: string; value: Blob };
}

function connect() {
  const opening = openDB<Cache>("jacked-training-v1", 1, {
    upgrade(db) {
      db.createObjectStore("journals");
      db.createObjectStore("images");
    },
    blocking: () => disconnect(opening),
    terminated: () => disconnect(opening),
  });
  void opening.catch(() => disconnect(opening));
  return opening;
}
let connection: ReturnType<typeof connect> | undefined;
function disconnect(opening = connection) {
  if (connection === opening) connection = undefined;
  void opening?.then(
    (db) => db.close(),
    () => {},
  );
}

// A suspended Chrome tab can otherwise hold a journal transaction open
// while the installed app is waiting to save or reopen the same journal.
const interrupted = new Error("Storage operation interrupted by suspension.");
let lifecycle = new AbortController();
let paused: Promise<void> | undefined;
let wake: (() => void) | undefined;
function suspend() {
  if (paused) return;
  paused = new Promise<void>((resolve) => {
    wake = resolve;
  });
  lifecycle.abort();
  disconnect();
}
function resume() {
  if (!paused) return;
  paused = undefined;
  lifecycle = new AbortController();
  wake?.();
}
if (typeof window !== "undefined") {
  document.addEventListener("freeze", suspend);
  document.addEventListener("resume", resume);
  window.addEventListener("pagehide", suspend);
  window.addEventListener("pageshow", resume);
}

type Store = "journals" | "images";
type Mode = "readonly" | "readwrite";
type Transaction<K extends Store, M extends Mode> = IDBPTransaction<
  Cache,
  [K],
  M
>;

export async function accessCache<K extends Store, M extends Mode, T>(
  name: K,
  mode: M,
  work: (tx: Transaction<K, M>) => Promise<T>,
): Promise<T> {
  for (;;) {
    if (paused) await paused;
    connection ??= connect();
    const opening = connection;
    const signal = lifecycle.signal;
    let tx: Transaction<K, M> | undefined;
    let stopped: Error | undefined;
    let reject!: (reason: Error) => void;
    const cancelled = new Promise<never>((_, fail) => {
      reject = fail;
    });
    function cancel(reason: Error) {
      try {
        tx?.abort();
      } catch {
        // A commit already handed to the browser can finish while frozen.
        if (reason === interrupted) return;
        if (mode === "readwrite")
          reason = new Error(
            "Device storage has not confirmed the save. Reopen the journal to check the change before saving it again.",
          );
      }
      stopped = reason;
      reject(reason);
    }
    const onFreeze = () => cancel(interrupted);
    signal.addEventListener("abort", onFreeze);
    const timer = setTimeout(() => {
      disconnect(opening);
      cancel(
        new Error(
          "Device storage stopped responding. Close other Jacked windows or tabs and try again. If this continues, restart your browser.",
        ),
      );
    }, 8000);
    async function run() {
      const db = await opening;
      // An IDB open request cannot be cancelled. Ignore late success after timeout.
      if (stopped) throw stopped;
      tx = db.transaction(name, mode);
      const [result] = await Promise.all([work(tx), tx.done]);
      return result;
    }
    try {
      return await Promise.race([run(), cancelled]);
    } catch (error) {
      if (error !== interrupted) throw error;
      // Only an operation aborted before commit is replayed on resume.
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", onFreeze);
    }
  }
}
