import { expect, test } from "@playwright/test";

test("supersets show future rounds but only enable the current round for logging", async ({
  page,
}) => {
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Explore the local demo").click();
  await button("Start routine “Upper body”").click();
  await button("Options for Barbell bench press").click();
  await page.getByRole("menuitem", { name: "Create superset" }).click();
  await button("2. Seated cable row").click();
  await button("Save superset").click();

  const card = page.getByRole("article", { name: "Superset" });
  const round = (n: number) =>
    card.getByRole("region", { name: `Round ${n}`, exact: true });
  const bench = round(1).getByRole("region", { name: "Barbell bench press" });
  const row = round(1).getByRole("region", { name: "Seated cable row" });
  await expect(card.getByRole("heading", { level: 4 })).toHaveText([
    "Round 1 of 3",
    "Round 2 of 3",
    "Round 3 of 3",
  ]);
  await expect(button("Previous round")).toHaveCount(0);
  await expect(button("Next round")).toHaveCount(0);
  await expect(card.getByText("Up next")).toHaveCount(1);
  await expect(bench).toContainText("Up next");
  await bench.getByLabel("Complete set 1").click();
  await expect(row).toContainText("Up next");
  const nextBench = round(2).getByRole("region", {
    name: "Barbell bench press",
  });
  const name = nextBench.getByRole("button", { name: "Barbell bench press" });
  await expect(name).toBeDisabled();
  await expect(nextBench.getByLabel("Set 2 reps")).toBeDisabled();
  await expect(nextBench.getByLabel("Complete set 2")).toBeDisabled();
  await row.getByLabel("Complete set 1").click();
  await expect(round(2)).toContainText("Up next");
  await expect(name).toBeEnabled();
  await expect(nextBench.getByLabel("Set 2 reps")).toBeEditable();
  await bench.getByLabel("Recorded set 1 options").click();
  await page.getByRole("menuitem", { name: "Correct set" }).click();
  await page.getByLabel("Weight (lb)", { exact: true }).fill("95");
  await button("Save correction").click();
  await expect(round(3).getByLabel("Set 3 weight in lb").first()).toHaveValue(
    "95",
  );
  await button("Add round").click();
  await expect(round(4).getByLabel("Set 4 reps")).toHaveCount(2);
  await expect(button("Next exercise")).toBeInViewport();
  await page.reload();
  await expect(round(1).getByLabel("Completed", { exact: true })).toHaveCount(
    2,
  );
  await expect(round(2)).toContainText("Up next");
  await expect(round(4).getByLabel("Set 4 reps")).toHaveCount(2);
  await button("Minimize exercise").click();
  await card.locator(".exercise-toggle").click();
  await expect(round(2)).toBeVisible();
  await expect(round(1)).toHaveCount(0);
  await button("Next round").click();
  await expect(round(3).getByLabel("Set 3 reps").first()).toBeDisabled();
  await expect(card.getByText("Up next")).toHaveCount(0);
  await button("Previous round").click();
  await expect(nextBench.getByLabel("Set 2 reps")).toBeEditable();
  await button("Previous round").click();
  await expect(round(1)).toBeVisible();
  await button("Focus on superset").click();
  await expect(card.getByRole("heading", { level: 4 })).toHaveCount(4);
  await expect(round(2)).toContainText("Up next");
});

test("logs superset rounds offline, rests after the selected exercise and saves the grouping to a routine", async ({
  page,
  context,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-02T12:00:00Z"));
  await page.goto("/");
  await page.getByRole("button", { name: "Explore the local demo" }).click();
  const start = page.getByRole("button", {
    name: "Start routine “Upper body”",
  });
  await start.click();
  const minimize = page.getByRole("button", { name: "Minimize exercise" });
  await minimize.click();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await context.setOffline(true);
  await page.getByLabel("Options for Barbell bench press").click();
  await page.getByRole("menuitem", { name: "Create superset" }).click();
  const create = page.getByRole("dialog", { name: "Create superset" });
  await create.getByRole("button", { name: "2. Seated cable row" }).click();
  await expect(
    create.getByLabel("Rest after").locator("option:checked"),
  ).toHaveText("1. Barbell bench press");
  await create.getByRole("button", { name: "Save superset" }).click();

  const card = page.getByRole("article", { name: "Superset" });
  const toggle = card.locator(".exercise-toggle");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(card.getByText("Round 1 of 3", { exact: true })).toBeHidden();
  await toggle.click();
  await expect(card.getByText("Round 1 of 3", { exact: true })).toBeVisible();
  const bench = card.getByRole("region", { name: "Barbell bench press" });
  const row = card.getByRole("region", { name: "Seated cable row" });
  const timer = page.getByRole("complementary", { name: "Rest timer" });
  await bench.getByLabel("Set 1 weight in lb").fill("92.5");
  await bench.getByLabel("Complete set 1").click();
  await expect(timer).toContainText("1:30");
  await expect(row).toContainText("Up next");
  await page.clock.setFixedTime(new Date("2026-12-02T12:00:20Z"));
  await page.reload();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(row).toContainText("Up next");
  await row.getByLabel("Complete set 1").click();
  await expect(card).toContainText("Round 2");
  await expect(bench.getByLabel("Set 2 weight in lb")).toHaveValue("92.5");
  await expect(row.getByLabel("Set 2 weight in lb")).toHaveValue("80");
  await expect(timer).toContainText("1:10");
  await timer.getByRole("button", { name: "Skip" }).click();

  await card.getByLabel("Superset options").click();
  await page.getByRole("menuitem", { name: "Edit superset" }).click();
  const edit = page.getByRole("dialog", { name: "Edit superset" });
  await edit
    .getByLabel("Rest after")
    .selectOption({ label: "2. Seated cable row" });
  await edit.getByRole("button", { name: "Save superset" }).click();
  await bench.getByLabel("Complete set 2").click();
  await expect(timer).toHaveCount(0);
  await row.getByLabel("Complete set 2").click();
  await expect(card).toContainText("Round 3");
  await expect(timer).toContainText("1:30");
  await card.getByLabel("Previous round").click();
  await expect(bench.getByLabel("Completed", { exact: true })).toBeVisible();
  await expect(row.getByLabel("Completed", { exact: true })).toBeVisible();

  await page
    .getByRole("button", { name: "Finish Workout", exact: true })
    .click();
  const finish = page.getByRole("dialog", { name: "Finish workout?" });
  await expect(finish.getByRole("listitem")).toHaveText([
    "Created superset with Barbell bench press + Seated cable row. Rest after Seated cable row",
  ]);
  await finish.getByRole("checkbox", { name: /Update “Upper body”/ }).check();
  await finish.getByRole("button", { name: "Save routine and finish" }).click();
  await start.click();
  await expect(card).toContainText("Round 1 of 2");
  await page.getByRole("button", { name: "Next exercise" }).click();
  await expect(page.locator(".exercise-name")).toHaveText("Overhead press");
  await minimize.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(card).toContainText("Rest after Seated cable row");
  await expect(card).toContainText("Round 1 of 2");
  for (const round of [1, 2]) {
    await bench.getByLabel(`Complete set ${round}`).click();
    await row.getByLabel(`Complete set ${round}`).click();
  }
  await expect(card).toContainText("Round 2 of 2");
  await expect(card.getByLabel("Next round")).toBeDisabled();
  await expect(card.getByLabel("Completed", { exact: true })).toHaveCount(2);
  await card.getByRole("button", { name: "Add round" }).click();
  await expect(card).toContainText("Round 3 of 3");
  await page.reload();
  await expect(card).toContainText("Round 3 of 3");
  await expect(bench.getByLabel("Set 3 weight in lb")).toHaveValue("92.5");
  await expect(row.getByLabel("Set 3 weight in lb")).toHaveValue("80");
  await expect(card.getByLabel("Set 3 reps")).toHaveCount(2);
  await expect(card.getByLabel("Next round")).toBeDisabled();
  const finishButton = page.getByRole("button", {
    name: "Finish Workout",
    exact: true,
  });
  await finishButton.click();
  await expect(finish).toBeVisible();
  await expect(finish.getByRole("checkbox")).toHaveCount(0);
  await finish.getByRole("button", { name: "Cancel" }).click();
  await card.getByLabel("Superset options").click();
  await page.getByRole("menuitem", { name: "Edit superset" }).click();
  await edit.getByLabel("Rest after").selectOption({ label: "Off" });
  await edit.getByRole("button", { name: "Save superset" }).click();
  await finishButton.click();
  await expect(finish.getByRole("listitem")).toHaveText([
    "Barbell bench press + Seated cable row · Rest after Seated cable row → Rest off",
  ]);
  await finish.getByRole("button", { name: "Cancel" }).click();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await page.reload();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
});

test("creates a routine superset with a timed library partner, disables rest and ungroups logged sets", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-09T18:00:00Z"));
  await page.goto("/");
  await page.getByRole("button", { name: "Explore the local demo" }).click();
  const nav = page.getByRole("navigation", { name: "Mobile navigation" });
  await nav.getByRole("button", { name: "Routines" }).click();
  await page.getByLabel("Manage Upper body").click();
  await page.getByRole("menuitem", { name: "Edit routine" }).click();
  const routine = page.getByRole("dialog", { name: "Edit routine" });
  await routine
    .getByRole("group", { name: /Exercise 1:/ })
    .getByRole("button", { name: "Create superset" })
    .click();
  const create = page.getByRole("dialog", { name: "Create superset" });
  await create
    .getByRole("button", { name: "Weighted plank", exact: true })
    .click();
  await create.getByRole("button", { name: "Add exercise" }).click();
  await create.getByRole("button", { name: "2. Seated cable row" }).click();
  await create.getByRole("button", { name: "Move Weighted plank up" }).click();
  await expect(
    create.getByLabel("Rest after").locator("option:checked"),
  ).toHaveText("1. Weighted plank");
  await create.getByLabel("Rest after").selectOption({ label: "Off" });
  await create.getByRole("button", { name: "Save superset" }).click();
  await routine.getByRole("button", { name: "Save routine" }).click();
  await nav.getByRole("button", { name: "Workout", exact: true }).click();
  await page
    .getByRole("button", { name: "Start routine “Upper body”" })
    .click();

  const card = page.getByRole("article", { name: "Superset" });
  await expect(card).toContainText("Rest off");
  const first = card.getByRole("region", { name: "Round 1" });
  const plank = first.getByRole("region", { name: "Weighted plank" });
  const startButton = card.getByRole("button", { name: /Start stopwatch/ });
  await expect(startButton).toHaveCount(1);
  await expect(plank.getByLabel("Set 1 seconds")).toHaveAttribute(
    "placeholder",
    "30",
  );
  await plank
    .getByRole("button", { name: "Start stopwatch for set 1" })
    .click();
  const stopwatch = page.getByRole("dialog", { name: "Weighted plank" });
  await expect(
    stopwatch.getByRole("button", { name: "Stop stopwatch" }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(
    plank.getByRole("button", { name: "Start stopwatch for set 1" }),
  ).toBeFocused();
  await expect(plank.getByLabel("Set 1 seconds")).toHaveValue("1");
  await plank.getByLabel("Set 1 seconds").fill("20");
  await expect(plank.locator(".logged .record-value")).toHaveText(["45", "20"]);
  await expect(startButton).toHaveCount(0);
  await first
    .getByRole("region", { name: "Barbell bench press" })
    .getByLabel("Complete set 1")
    .click();
  await first
    .getByRole("region", { name: "Seated cable row" })
    .getByLabel("Complete set 1")
    .click();
  await expect(card.getByRole("region", { name: "Round 2" })).toContainText(
    "Up next",
  );
  await expect(startButton).toHaveAccessibleName("Start stopwatch for set 2");
  await expect(page.getByLabel("Rest timer")).toHaveCount(0);
  await page.getByRole("button", { name: "Minimize exercise" }).click();
  await card.getByLabel("Superset options").click();
  await page.getByRole("menuitem", { name: "Edit superset" }).click();
  await page.getByRole("button", { name: "Ungroup exercises" }).click();
  await expect(card).toHaveCount(0);
  const solo = page
    .locator(".exercise-card")
    .filter({ hasText: "Weighted plank" });
  const toggle = solo.getByRole("button", {
    name: "Weighted plank",
    exact: true,
  });
  if ((await toggle.getAttribute("aria-expanded")) === "false")
    await toggle.click();
  await expect(solo.getByLabel("Recorded set 1 options")).toBeVisible();
  await solo.getByLabel("Options for Weighted plank").click();
  await page.getByRole("menuitem", { name: "Create superset" }).click();
  await create.getByRole("button", { name: "2. Barbell bench press" }).click();
  await create.getByRole("button", { name: "Save superset" }).click();
  await expect(card.locator(".exercise-toggle")).toHaveAttribute(
    "aria-expanded",
    "false",
  );
});
