import { expect, test } from "@playwright/test";
import type { Snapshot } from "../src/data/store";

test.use({ timezoneId: "America/Los_Angeles" });

test("edits the two-week plan offline and starts the routine when its day comes around", async ({
  page,
  context,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-03T07:59:00Z"));
  await page.goto("/");
  await page.getByRole("button", { name: "Explore the local demo" }).click();
  const schedule = page.getByRole("region", { name: "Two-week schedule" });
  const days = schedule.getByRole("button", { name: /^Day \d+,/ });
  await expect(days).toHaveCount(14);
  const boxes = await days.evaluateAll((buttons) =>
    buttons.map((b) => {
      const { y, width, height } = b.getBoundingClientRect();
      return { y, width, height };
    }),
  );
  expect(boxes.every((b) => Math.abs(b.width - b.height) < 1)).toBe(true);
  expect(boxes.slice(0, 7).every((b) => b.y === boxes[0].y)).toBe(true);
  expect(
    boxes.slice(7).every((b) => b.y === boxes[7].y && b.y > boxes[0].y),
  ).toBe(true);
  const today = schedule.locator('button[aria-current="date"]');
  await expect(today).toHaveAccessibleName("Day 10, today, Upper body");
  await expect(today).toHaveAttribute("aria-pressed", "true");
  await expect(
    schedule.getByRole("heading", { name: "Upper body" }),
  ).toBeVisible();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await days.nth(10).click();
  await expect(
    schedule.getByRole("heading", { name: "Rest day" }),
  ).toBeVisible();
  const edit = schedule.getByRole("button", { name: "Edit day plan" });
  await edit.click();
  await page
    .getByLabel("Planned workout")
    .selectOption({ label: "Lower body" });
  await page.getByRole("button", { name: "Save plan" }).click();
  await expect(schedule).toContainText(
    "Back squat · Romanian deadlift · Weighted plank",
  );
  await page.reload();
  await expect(today).toHaveAccessibleName("Day 10, today, Upper body");
  await expect(today).toHaveAttribute("aria-pressed", "true");
  await page.clock.setFixedTime(new Date("2026-12-03T08:00:00Z"));
  await expect(today).toHaveAccessibleName("Day 11, today, Lower body");
  await expect(today).toHaveAttribute("aria-pressed", "true");
  await page.clock.setFixedTime(new Date("2026-12-17T08:00:00Z"));
  await expect(
    schedule.getByRole("button", { name: "Start Lower body" }),
  ).toBeVisible();
  await schedule.getByRole("button", { name: "Start Lower body" }).click();
  await expect(page.locator(".exercise-name")).toHaveText([
    "Back squat",
    "Romanian deadlift",
    "Weighted plank",
  ]);
  await edit.click();
  await page.getByLabel("Planned workout").selectOption({ label: "Rest day" });
  await page.getByRole("button", { name: "Save plan" }).click();
  await expect(schedule.getByRole("button", { name: /^Start / })).toHaveCount(
    0,
  );
  await expect(page.getByRole("timer", { name: "Elapsed time" })).toBeVisible();
});

test("an older cached journal can create and schedule a new routine", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-02T20:00:00Z"));
  await page.goto("/");
  await page.getByRole("button", { name: "Explore the local demo" }).click();
  const schedule = page.getByRole("region", { name: "Two-week schedule" });
  await expect(schedule).toBeVisible();
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const owner = sessionStorage.getItem("jacked.demo");
        if (!owner) throw Error("Missing demo account.");
        const open = indexedDB.open("jacked-training-v1");
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction("journals", "readwrite");
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
          const records = tx.objectStore("journals");
          const read = records.get(owner);
          read.onsuccess = () => {
            const cached = read.result as Snapshot;
            Reflect.deleteProperty(cached.data, "schedule_days");
            Reflect.deleteProperty(cached.base, "schedule_days");
            records.put(cached, owner);
          };
        };
        open.onerror = () => reject(open.error);
      }),
  );
  await page.reload();
  await expect(
    schedule.getByRole("heading", { name: "Rest day" }),
  ).toBeVisible();
  await schedule.getByRole("button", { name: "Edit day plan" }).click();
  await page.getByRole("button", { name: "New routine", exact: true }).click();
  await page.getByLabel("Routine name").fill("Mobility");
  await page.getByRole("button", { name: "Save routine" }).click();
  await expect(
    page.getByLabel("Planned workout").locator("option:checked"),
  ).toHaveText("Mobility");
  await page.getByRole("button", { name: "Save plan" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(
    schedule.getByRole("button", { name: "Start Mobility" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Upper body.*exercises/ }),
  ).toBeVisible();
});
