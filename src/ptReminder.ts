import { useEffect, useMemo } from "react";
import { ptForDay, ptReminderPlan } from "./data/pt";
import type { JournalStore, Snapshot } from "./data/store";
import type { DevicePermissions } from "./device";
import { androidApp, workoutNotification } from "./native";

const tag = "jacked-pt";

export async function dismissPTReminder() {
  if (androidApp) return workoutNotification.syncPT({});
  if (!("serviceWorker" in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration();
  for (const n of (await registration?.getNotifications({ tag })) ?? [])
    n.close();
}

function remainingPT(s: Snapshot, midnight: number) {
  return ptForDay(s, midnight)
    .filter(({ sources }) => !sources.length)
    .map(({ exercise }) => exercise.name)
    .join(", ");
}

async function syncWebReminder(
  store: JournalStore,
  time: string,
  midnight: number,
  remaining: string,
) {
  const registration = await navigator.serviceWorker.ready;
  const shown = store.snapshot?.local.ptReminder?.lastShown === midnight;
  let body = remaining;
  if (shown) {
    // Keep a visible list current without bringing back a dismissed alert.
    const [alert] = await registration.getNotifications({ tag });
    if (!alert || alert.body === remaining) return;
  } else {
    // Claim the reminder in the journal transaction, even with several tabs open.
    body = "";
    await store.update((s) => {
      const reminder = s.local.ptReminder;
      if (
        !reminder?.enabled ||
        reminder.time !== time ||
        reminder.lastShown === midnight
      )
        return;
      body = remainingPT(s, midnight);
      if (body) reminder.lastShown = midnight;
    }, false);
  }
  if (body) {
    await registration.showNotification("PT left today", {
      tag,
      body,
      silent: shown,
      icon: "/icon-192.png",
    });
  }
}

export function usePTReminder(
  s: Snapshot | null,
  store: JournalStore,
  now: number,
  permissions: DevicePermissions,
) {
  const reminder = s?.local.ptReminder;
  const time = reminder?.enabled ? reminder.time : undefined;
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  const [hour, minute] = time?.split(":").map(Number) ?? [];
  const deadline = time ? new Date(now).setHours(hour, minute, 0, 0) : 0;
  const due = now >= deadline && now < deadline + 60000;
  const showList = due || reminder?.lastShown === midnight;
  const ready = !!s;
  const plan = useMemo(
    () =>
      androidApp && s && time
        ? JSON.stringify(ptReminderPlan(s.data))
        : undefined,
    [s, time],
  );
  const remaining = useMemo(
    () =>
      !androidApp && s && time && showList ? remainingPT(s, midnight) : "",
    [s, time, showList, midnight],
  );

  useEffect(() => {
    if (!ready) return;
    // Checking again at the deadline also covers a foreground phone without
    // exact alarm access. Android arbitrates between this and the system alarm.
    if (androidApp) {
      void workoutNotification.syncPT({ time, plan }).catch(console.error);
      return;
    }
    if (!("serviceWorker" in navigator) || permissions.display === "checking")
      return;
    if (!time || !remaining || permissions.display !== "granted") {
      void dismissPTReminder().catch(console.error);
    } else if (showList) {
      void syncWebReminder(store, time, midnight, remaining).catch(
        console.error,
      );
    }
  }, [ready, plan, remaining, time, permissions, showList, midnight, store]);
}
