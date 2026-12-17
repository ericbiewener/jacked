import { expect, test } from "@playwright/test";

test.use({
  timezoneId: "America/Los_Angeles",
  // Keep getNotifications() isolated from other Chrome processes on the host.
  launchOptions: { args: ["--disable-features=NativeNotifications"] },
});

test("PT counts today's sets in a resumed workout and repeats on selected weekdays", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-16T07:59:00Z"));
  await page.goto("/");
  await page.getByText("Explore the local demo").click();
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await expect(button("PT").locator("svg")).toBeVisible();
  await expect(button("PT")).toHaveText("");
  await button("PT").click();
  await button("Manage exercises").click();
  await page.getByRole("button", { name: /Barbell bench press/ }).click();
  await button("Edit exercise").click();
  await page.getByRole("switch", { name: /Physical therapy/ }).click();
  await expect(button("Every day")).toHaveAttribute("aria-pressed", "true");
  await button("Tuesday").click();
  await button("Thursday").click();
  await button("Save exercise").click();
  await button("Close dialog").click();
  await expect(page.getByText("Repetitions · PT · Tue, Thu")).toBeVisible();
  await button("Workout").click();
  const saved = page.locator(".saved-item").filter({ hasText: "Upper body" });
  await saved.getByRole("button", { name: /Options for/ }).click();
  await page.getByRole("menuitem", { name: "Resume" }).click();
  await button("Minimize exercise").click();
  await button("PT").click();
  await expect(page.getByRole("status")).toHaveText("0 of 1 done");
  await button("Workout").click();
  const bench = page.locator(".exercise-card").first();
  await bench.getByRole("button", { name: "Add set" }).click();
  await bench.getByLabel("Set 4 reps").fill("12");
  await bench.getByLabel("Complete set 4").click();
  await button("PT").click();
  await expect(page.getByText("1 set in Upper body")).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("1 of 1 done");
  await button("Workout").click();
  await bench.getByLabel("Recorded set 4 options").click();
  await page.getByRole("menuitem", { name: "Undo completion" }).click();
  await button("Undo set").click();
  await button("PT").click();
  await expect(page.getByRole("status")).toHaveText("0 of 1 done");
  await page.clock.setFixedTime(new Date("2026-12-16T08:00:00Z"));
  await expect(page.getByText(/No PT exercises scheduled/)).toBeVisible();
  await page.clock.setFixedTime(new Date("2026-12-22T18:00:00Z"));
  await expect(page.getByRole("status")).toHaveText("0 of 1 done");
});

test("daily PT logs timed sets offline without replacing a workout", async ({
  page,
  context,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-15T19:00:00Z"));
  await page.goto("/");
  await page.getByText("Explore the local demo").click();
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Start routine “Upper body”").click();
  await button("Complete set 1").click();
  await button("Minimize exercise").click();
  await button("Exercises").click();
  await button("New exercise").click();
  await page.getByLabel("Name", { exact: true }).fill("Wall sit");
  await button("Timed (seconds)").click();
  await page.getByRole("switch", { name: /Physical therapy/ }).click();
  await button("Save exercise").click();
  await button("PT").click();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.getByText("Wall sit").click();
  await button("Start stopwatch for set 1").click();
  await expect(button("Stop stopwatch")).toBeVisible();
  await page.reload();
  await page.clock.setFixedTime(new Date("2026-12-15T19:00:27Z"));
  await button("Stop stopwatch").click();
  await expect(page.getByLabel("Set 1 seconds")).toHaveValue("27");
  await button("Complete set 1").click();
  await expect(page.getByLabel("Rest timer")).toContainText("1:03");
  await button("Add set").click();
  await page.getByLabel("Set 2 seconds").fill("30");
  await button("Complete set 2").click();
  await expect(page.getByText("2 sets in PT")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("status")).toHaveText("1 of 1 done");
  await expect(page.locator(".logged .record-value")).toHaveText([
    "0",
    "27",
    "0",
    "30",
  ]);
  await button("Notes and history for Wall sit").click();
  await expect(page.getByRole("dialog")).toContainText("Physical therapy");
  await button("Close dialog").click();
  await button("Workout").click();
  await expect(page.getByRole("timer", { name: "Elapsed time" })).toHaveText(
    "0:27 elapsed",
  );
  await expect(page.locator(".logged")).toHaveCount(1);
  await button("PT").click();
  await page.clock.setFixedTime(new Date("2026-12-16T08:00:00Z"));
  await expect(page.getByRole("status")).toHaveText("0 of 1 done");
  await page.getByText("Wall sit").click();
  await expect(page.getByLabel("Set 2 seconds")).toHaveAttribute(
    "placeholder",
    "30",
  );
});

test("PT reminder lists only what is left, opens PT and clears on completion", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["notifications"]);
  await page.clock.setFixedTime(new Date("2026-12-16T17:00:00Z"));
  await page.goto("/");
  await page.getByText("Explore the local demo").click();
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const toggle = page.getByRole("switch", { name: "PT reminder" });
  const time = page.getByLabel("Reminder time");
  const notifications = () =>
    page.evaluate(async () =>
      (
        await (
          await navigator.serviceWorker.ready
        ).getNotifications({ tag: "jacked-pt" })
      ).map(({ body }) => body),
    );
  await button("Exercises").click();
  for (const name of [
    "Barbell bench press",
    "Seated cable row",
    "Weighted plank",
    "Back squat",
  ]) {
    await page.getByRole("button", { name: new RegExp(name) }).click();
    await button("Edit exercise").click();
    await page.getByRole("switch", { name: /Physical therapy/ }).click();
    if (name === "Back squat") await button("Thursday").click();
    await button("Save exercise").click();
    await button("Close dialog").click();
  }
  await button("Workout").click();
  await button("Start routine “Upper body”").click();
  await button("Complete set 1").click();
  await button("Minimize exercise").click();
  await button("Settings").click();
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await expect(toggle).toBeChecked();
  await time.fill("09:15");
  await expect(time).toHaveValue("09:15");
  await page.reload();
  await expect(toggle).toBeChecked();
  await expect(time).toHaveValue("09:15");
  await expect.poll(notifications).toEqual([]);
  await page.clock.setFixedTime(new Date("2026-12-16T17:15:00Z"));
  await expect
    .poll(notifications)
    .toEqual(["Seated cable row, Weighted plank"]);
  await page.evaluate(() =>
    navigator.serviceWorker.dispatchEvent(
      new MessageEvent("message", { data: { type: "open-pt" } }),
    ),
  );
  await expect(
    page.getByRole("heading", { name: "Physical therapy" }),
  ).toBeVisible();
  await expect(page.getByText("1 of 3 done")).toBeVisible();
  for (const name of ["Seated cable row", "Weighted plank"]) {
    const card = page.getByRole("article", { name });
    await card.getByText(name).click();
    await card.getByLabel("Complete set 1").click();
    if (name === "Seated cable row")
      await expect.poll(notifications).toEqual(["Weighted plank"]);
  }
  await expect(page.getByText("3 of 3 done")).toBeVisible();
  await expect.poll(notifications).toEqual([]);
  await button("Settings").click();
  await page.goto("/?pt=1");
  await expect(page.getByText("3 of 3 done")).toBeVisible();
  await expect(page).toHaveURL("/");
  await page.clock.setFixedTime(new Date("2026-12-17T17:15:00Z"));
  await expect
    .poll(notifications)
    .toEqual([
      "Back squat, Barbell bench press, Seated cable row, Weighted plank",
    ]);
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    for (const n of await registration.getNotifications({ tag: "jacked-pt" }))
      n.close();
  });
  await page.reload();
  await button("Settings").click();
  await expect.poll(notifications).toEqual([]);
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await page.clock.setFixedTime(new Date("2026-12-18T17:15:00Z"));
  await button("PT").click();
  await expect(page.getByText("0 of 3 done")).toBeVisible();
  await expect.poll(notifications).toEqual([]);
});

test("a completed PT day stays quiet at the reminder time", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["notifications"]);
  await page.clock.setFixedTime(new Date("2026-12-16T17:00:00Z"));
  await page.goto("/");
  await page.getByText("Explore the local demo").click();
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Exercises").click();
  await page.getByRole("button", { name: /Barbell bench press/ }).click();
  await button("Edit exercise").click();
  await page.getByRole("switch", { name: /Physical therapy/ }).click();
  await button("Save exercise").click();
  await button("Close dialog").click();
  await button("Settings").click();
  await page.getByLabel("Reminder time").fill("09:01");
  await page.getByRole("switch", { name: "PT reminder" }).click();
  await button("Workout").click();
  await button("Start routine “Upper body”").click();
  await button("Complete set 1").click();
  await button("Minimize exercise").click();
  await button("PT").click();
  await expect(page.getByText("1 of 1 done")).toBeVisible();
  await page.clock.setFixedTime(new Date("2026-12-16T17:01:00Z"));
  await expect(page.getByLabel("Rest timer")).toContainText("0:30");
  const tags = await page.evaluate(async () =>
    (await (await navigator.serviceWorker.ready).getNotifications()).map(
      (n) => n.tag,
    ),
  );
  expect(tags).toEqual(["jacked-workout"]);
});
