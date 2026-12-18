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
  await expect(
    schedule.getByRole("heading", { name: "Two-week schedule" }),
  ).toHaveCount(0);
  const days = schedule.getByRole("button", { name: / · Week [12],/ });
  const firstWeek = ["", "U", "", "L", "", "U", ""];
  const secondWeek = ["", "L", "", "U", "", "L", ""];
  await expect(days).toHaveText([...firstWeek, ...secondWeek]);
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
  await expect(today).toHaveAccessibleName(
    "Wednesday · Week 2, today, Upper body",
  );
  await expect(schedule.getByText("Today · Wednesday · Week 2")).toBeVisible();
  await expect(today).toHaveAttribute("aria-pressed", "true");
  await expect(
    schedule.getByRole("heading", { name: "Upper body" }),
  ).toBeVisible();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await schedule
    .getByRole("button", { name: "Thursday · Week 2, Rest day" })
    .click();
  await expect(
    schedule.getByText("Thursday · Week 2", { exact: true }),
  ).toBeVisible();
  await expect(
    schedule.getByRole("heading", { name: "Rest day" }),
  ).toBeVisible();
  const edit = schedule.getByRole("button", { name: "Edit day plan" });
  await edit.click();
  await page
    .getByLabel("Planned workout")
    .selectOption({ label: "Lower body" });
  await page.getByRole("button", { name: "Save plan" }).click();
  await expect(
    schedule.getByRole("heading", { name: "Lower body" }),
  ).toBeVisible();
  await expect(schedule).not.toContainText("Back squat");
  await expect(
    schedule.getByRole("button", { name: "Thursday · Week 2, Lower body" }),
  ).toHaveText("L");
  await expect(schedule.getByRole("button", { name: /^Start / })).toHaveCount(
    0,
  );
  await page.reload();
  await expect(today).toHaveAccessibleName(
    "Wednesday · Week 2, today, Upper body",
  );
  await expect(today).toHaveAttribute("aria-pressed", "true");
  await page.clock.setFixedTime(new Date("2026-12-03T08:00:00Z"));
  await expect(today).toHaveAccessibleName(
    "Thursday · Week 2, today, Lower body",
  );
  await expect(today).toHaveAttribute("aria-pressed", "true");
  await page.clock.setFixedTime(new Date("2026-12-17T08:00:00Z"));
  await expect(
    schedule.getByRole("button", { name: "Start Lower body" }),
  ).toBeVisible();
  await schedule.getByRole("button", { name: "Start Lower body" }).click();
  await page.getByRole("button", { name: "Minimize exercise" }).click();
  await expect(page.locator(".exercise-name")).toHaveText([
    "Back squat",
    "Romanian deadlift",
    "Weighted plank",
  ]);
  await expect(schedule).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("timer", { name: "Elapsed time" })).toBeVisible();
  await expect(schedule).toHaveCount(0);
  await page
    .getByRole("button", { name: "Finish Workout", exact: true })
    .click();
  await page
    .getByRole("dialog", { name: "Finish workout?" })
    .getByRole("button", { name: "Finish workout", exact: true })
    .click();
  await expect(today).toHaveAccessibleName(
    "Thursday · Week 2, today, Lower body",
  );
  await edit.click();
  await page.getByLabel("Planned workout").selectOption({ label: "Rest day" });
  await page.getByRole("button", { name: "Save plan" }).click();
  await expect(today).toHaveText("");
  await expect(schedule.getByRole("button", { name: /^Start / })).toHaveCount(
    0,
  );
});

test("an older cached journal can create and schedule a new routine", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-06T20:00:00Z"));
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
            Reflect.deleteProperty(cached.data, "routine_parts");
            Reflect.deleteProperty(cached.base, "routine_parts");
            Reflect.deleteProperty(cached.data, "combo_supersets");
            Reflect.deleteProperty(cached.base, "combo_supersets");
            for (const routine of Object.values(cached.data.routines))
              Reflect.deleteProperty(routine, "is_combo");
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
  const today = schedule.locator('button[aria-current="date"]');
  await expect(today).toHaveAccessibleName("Sunday · Week 1, today, Mobility");
  await page.clock.setFixedTime(new Date("2026-12-13T20:00:00Z"));
  await expect(today).toHaveAccessibleName("Sunday · Week 2, today, Rest day");
  await schedule
    .getByRole("button", { name: "Sunday · Week 1, Mobility" })
    .click();
  await expect(
    schedule.getByRole("heading", { name: "Mobility" }),
  ).toBeVisible();
  await expect(schedule.getByRole("button", { name: /^Start / })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole("button", { name: "Start routine “Upper body”" }),
  ).toBeVisible();
});
