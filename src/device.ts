import { useEffect } from "react";
import { prefs } from "./data/model";
import type { JournalStore, Snapshot } from "./data/store";
import { androidApp, workoutNotification } from "./native";

let audio: AudioContext | undefined;
export function unlockAudio() {
  try {
    audio ??= new AudioContext();
    if (audio.state !== "running") void audio.resume().catch(() => {});
  } catch {
    /* Audio output is unavailable on this device. */
  }
}
function chime() {
  if (audio?.state !== "running") return;
  for (const [i, hz] of [660, 880].entries()) {
    const tone = audio.createOscillator(),
      gain = audio.createGain(),
      start = audio.currentTime + i * 0.2;
    tone.frequency.value = hz;
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.exponentialRampToValueAtTime(0.14, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
    tone.connect(gain);
    gain.connect(audio.destination);
    tone.start(start);
    tone.stop(start + 0.24);
  }
}
export async function dismissNotification() {
  if (androidApp) return workoutNotification.sync({});
  if (!("serviceWorker" in navigator)) return;
  const r = await navigator.serviceWorker.getRegistration();
  for (const n of (await r?.getNotifications({ tag: "jacked-workout" })) ?? [])
    n.close();
}
export async function notificationPermission(request = false) {
  if (androidApp) {
    const { display } = request
      ? await workoutNotification.requestPermissions()
      : await workoutNotification.checkPermissions();
    return display.startsWith("prompt") ? "default" : display;
  }
  if (request && "Notification" in window)
    return Notification.requestPermission();
  return "Notification" in window ? Notification.permission : "unsupported";
}
export function useDevice(
  s: Snapshot | null,
  store: JournalStore,
  now: number,
  notifications: string,
) {
  const active = s?.local.active,
    timer = s?.local.timer,
    awake = s ? prefs(s).keep_awake : false;
  useEffect(() => {
    if (!active || !awake || !("wakeLock" in navigator)) return;
    let live = true,
      lock: WakeLockSentinel | undefined;
    async function acquire() {
      if (document.visibilityState === "visible") {
        try {
          const next = await navigator.wakeLock.request("screen");
          if (live) lock = next;
          else void next.release();
        } catch {
          /* OS may decline the lock. */
        }
      }
    }
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      live = false;
      void lock?.release();
      document.removeEventListener("visibilitychange", acquire);
    };
  }, [active, awake]);
  useEffect(() => {
    if (!timer || timer.alerted || timer.end > now) return;
    let expired = false;
    void store
      .update((fresh) => {
        const t = fresh.local.timer;
        if (t && t.set === timer.set && t.end === timer.end && !t.alerted) {
          t.alerted = true;
          expired = true;
        }
      }, false)
      .then(() => {
        if (expired) {
          chime();
          navigator.vibrate?.([120, 80, 120]);
        }
      })
      .catch(() => {});
  }, [now, timer, store]);
  const name = s && active ? s.data.workouts[active]?.name : "";
  const end = timer?.end,
    alerted = timer?.alerted;
  useEffect(() => {
    if (active === undefined || notifications === "checking") return;
    if (androidApp) {
      void workoutNotification
        .sync(
          active
            ? {
                title: name || "Workout active",
                end: alerted ? undefined : end,
              }
            : {},
        )
        .catch(console.error);
      return;
    }
    if (notifications !== "granted" || !("serviceWorker" in navigator)) return;
    let live = true;
    void (async () => {
      const reg = await navigator.serviceWorker.ready;
      if (!reg || !live) return;
      if (!active) {
        await dismissNotification();
        return;
      }
      const restBody =
        end && !alerted
          ? `Rest ends at ${new Date(end).toLocaleTimeString()}. Tap to open your workout.`
          : alerted
            ? "Rest ended. Your workout is active."
            : undefined;
      await reg.showNotification((restBody && name) || "Workout active", {
        tag: "jacked-workout",
        icon: restBody ? "/icon-192.png" : undefined,
        body: restBody,
        silent: !alerted,
        requireInteraction: true,
        data: { workout: active },
      });
    })().catch(() => {});
    return () => {
      live = false;
    };
  }, [active, name, end, alerted, notifications]);
}
