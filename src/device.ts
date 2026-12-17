import { useEffect, useEffectEvent } from "react";
import { prefs, runningRestTimer } from "./data/model";
import type { JournalStore, Snapshot } from "./data/store";
import { androidApp, workoutNotification } from "./native";
import { dismissPTReminder, usePTReminder } from "./ptReminder";

let audio: AudioContext | undefined;
export function unlockAudio() {
  if (androidApp) return;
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
async function dismissWorkout() {
  if (androidApp) return workoutNotification.sync({ active: false });
  if (!("serviceWorker" in navigator)) return;
  const r = await navigator.serviceWorker.getRegistration();
  for (const n of (await r?.getNotifications({ tag: "jacked-workout" })) ?? [])
    n.close();
}
export async function dismissNotifications() {
  await Promise.all([dismissWorkout(), dismissPTReminder()]);
}
export type DevicePermissions = {
  display: string;
  ptDisplay?: string;
  exactAlarms?: boolean;
};
export async function devicePermissions(
  request = false,
): Promise<DevicePermissions> {
  if (androidApp) {
    const { display, ptDisplay, exactAlarms } = request
      ? await workoutNotification.requestPermissions()
      : await workoutNotification.checkPermissions();
    return {
      display: display.startsWith("prompt") ? "default" : display,
      ptDisplay: ptDisplay.startsWith("prompt") ? "default" : ptDisplay,
      exactAlarms,
    };
  }
  if (request && "Notification" in window)
    return { display: await Notification.requestPermission() };
  return {
    display: "Notification" in window ? Notification.permission : "unsupported",
  };
}
export function useDevice(
  s: Snapshot | null,
  store: JournalStore,
  now: number,
  permissions: DevicePermissions,
) {
  const notifications = permissions.display;
  usePTReminder(s, store, now, permissions);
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
    if (!timer || runningRestTimer(timer, now)) return;
    let shouldAlert = false;
    void store
      .update((fresh) => {
        const t = fresh.local.timer;
        const matches = t?.set === timer.set && t.end === timer.end;
        shouldAlert = matches && !t.alerted;
        if (matches) fresh.local.timer = null;
      }, false)
      .then(() => {
        if (shouldAlert && !androidApp) {
          chime();
          navigator.vibrate?.([120, 80, 120]);
        }
      })
      .catch(() => {});
  }, [now, timer, store]);
  const name = s && active ? s.data.workouts[active]?.name : "";
  const end = runningRestTimer(timer, now)?.end;
  // A due deadline lets native code claim the chime if an inexact alarm is still pending.
  // Skip and finish send no deadline, so they always cancel silently.
  const expiredAndroidEnd =
    androidApp && !end && !timer?.alerted ? timer?.end : undefined;
  const shouldSoundOnExpiry = useEffectEvent(
    () => !!timer && !timer.alerted && timer.end <= now,
  );
  useEffect(() => {
    if (active === undefined) return;
    if (androidApp) {
      void workoutNotification
        .sync({ active: !!active, end: end ?? expiredAndroidEnd })
        .catch(console.error);
      return;
    }
    if (notifications !== "granted" || !("serviceWorker" in navigator)) return;
    const expired = shouldSoundOnExpiry();
    let live = true;
    void (async () => {
      const reg = await navigator.serviceWorker.ready;
      if (!reg || !live) return;
      if (!active) {
        await dismissWorkout();
        return;
      }
      const restBody = end
        ? `Rest ends at ${new Date(end).toLocaleTimeString()}. Tap to open your workout.`
        : undefined;
      await reg.showNotification((restBody && name) || "Workout active", {
        tag: "jacked-workout",
        icon: restBody ? "/icon-192.png" : undefined,
        body: restBody,
        silent: !expired,
        requireInteraction: true,
        data: { workout: active },
      });
    })().catch(() => {});
    return () => {
      live = false;
    };
  }, [active, name, end, expiredAndroidEnd, notifications]);
}
