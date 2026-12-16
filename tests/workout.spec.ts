import { expect, test } from "@playwright/test";

test("focuses one exercise at a time and preserves drafts, rest and the overview layout", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 600 });
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Explore the local demo").click();
  await button("Start routine “Upper body”").click();
  const exercise = page.locator(".exercise-name");
  const next = button("Next exercise");
  const minimize = button("Minimize exercise");
  await expect(exercise).toHaveText("Barbell bench press");
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await expect(page.getByRole("banner")).toHaveCount(0);
  await expect(minimize).toBeInViewport();
  const second = page.getByRole("group", { name: "Set 2" });
  const weight = page.getByLabel("Set 2 weight in lb");
  await expect(second).toBeVisible();
  await expect(second).toHaveCSS("opacity", "0.5");
  await expect(weight).toBeDisabled();
  await expect(page.getByLabel("Set 2 reps")).toBeDisabled();
  await expect(button("Complete set 2")).toBeDisabled();
  await expect(button("Remove set row 2")).toBeDisabled();
  await button("Remove set row 1").press("Tab");
  await expect(button("Add set")).toBeFocused();
  await button("Complete set 1").click();
  await expect(second).toHaveCSS("opacity", "1");
  await expect(weight).toBeEditable();
  await expect(button("Complete set 2")).toBeEnabled();
  await button("Add set").click();
  await expect(page.getByLabel("Set 4 weight in lb")).toBeDisabled();
  await weight.fill("97.5");
  await expect(next).toBeInViewport({ ratio: 1 });
  await next.tap();
  await expect(exercise).toHaveText("Seated cable row");
  await expect(page.getByLabel("Set 1 weight in lb")).toHaveValue("80");
  await expect(page.getByLabel("Rest timer")).toBeInViewport();
  await page.reload();
  await expect(exercise).toHaveText("Seated cable row");
  await button("Previous exercise").click();
  await expect(weight).toHaveValue("97.5");
  await expect(page.getByLabel("Set 4 weight in lb")).toHaveValue("97.5");
  await expect(page.locator(".logged")).toHaveCount(1);
  await minimize.click();
  await expect(exercise).toHaveText([
    "Barbell bench press",
    "Seated cable row",
    "Overhead press",
  ]);
  await expect(button("Seated cable row")).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  await button("Focus on Seated cable row").click();
  await expect(page.getByLabel("Set 1 reps")).toBeEditable();
  await next.click();
  await expect(exercise).toHaveText("Overhead press");
  await expect(next).toHaveCount(0);
  await expect(button("Finish Workout")).toBeInViewport();
  await minimize.click();
  await expect(button("Focus on Overhead press")).toBeFocused();
  await expect(button("Seated cable row")).toHaveAttribute(
    "aria-expanded",
    "false",
  );
});

test("focus follows the selected occurrence through reordering, Quick Add and removal", async ({
  page,
}) => {
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Explore the local demo").click();
  await button("Start routine “Upper body”").click();
  const options = button("Options for Barbell bench press");
  await button("Complete set 1").click();
  await options.click();
  await page.getByRole("menuitem", { name: "Move down" }).click();
  await expect(page.getByText("Exercise 2 of 3")).toBeVisible();
  await expect(page.locator(".logged")).toHaveCount(1);
  await button("Quick Add").click();
  await page.getByRole("button", { name: /Barbell bench press/ }).click();
  await expect(page.getByText("Exercise 4 of 4")).toBeVisible();
  await expect(button("Complete set 1")).toBeVisible();
  await options.click();
  await page.getByRole("menuitem", { name: "Remove exercise" }).click();
  await button("Continue").click();
  await expect(page.locator(".exercise-name")).toHaveText("Overhead press");
  await button("Previous exercise").click();
  await expect(page.locator(".logged")).toHaveCount(1);
});

test("only tapping Play starts a workout from Your routines", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Explore the local demo" }).click();
  const tile = page.locator(".routine-tile").filter({ hasText: "Lower body" });
  await tile.getByText("Lower body", { exact: true }).tap();
  await tile.getByText("3 exercises").tap();
  const timer = page.getByRole("timer", { name: "Elapsed time" });
  await expect(timer).toHaveCount(0);
  await tile.getByRole("button", { name: "Start routine “Lower body”" }).tap();
  await expect(timer).toBeVisible();
  await expect(page.locator(".active-head h2")).toHaveText("Lower body");
});

test("saved duration stays fixed until a resumed workout finishes", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-02T12:00:00Z"));
  await page.goto("/");
  await page.getByRole("button", { name: "Explore the local demo" }).click();
  const saved = page.locator(".saved-item").filter({ hasText: "Upper body" });
  await expect(saved).toContainText("9 sets · 42:00");
  await saved.getByRole("button", { name: /Options for/ }).click();
  await page.getByRole("menuitem", { name: "Resume" }).click();
  const timer = page.getByRole("timer", { name: "Elapsed time" });
  await expect(timer).toHaveText("42:00 elapsed");
  await page.clock.setFixedTime(new Date("2026-12-02T12:05:00Z"));
  await expect(timer).toHaveText("47:00 elapsed");

  await page.getByRole("button", { name: "Minimize exercise" }).click();
  const nav = page.getByRole("navigation", { name: "Mobile navigation" });
  await nav.getByRole("button", { name: "Saved", exact: true }).click();
  await expect(saved).toContainText("9 sets · 42:00");
  await nav.getByRole("button", { name: "Workout", exact: true }).click();
  await page
    .getByRole("button", { name: "Finish Workout", exact: true })
    .click();
  await page
    .getByRole("dialog", { name: "Finish workout?" })
    .getByRole("button", { name: "Finish workout", exact: true })
    .click();
  await expect(saved).toContainText("9 sets · 47:00");
  await page.clock.setFixedTime(new Date("2026-12-03T12:00:00Z"));
  await page.reload();
  await expect(saved).toContainText("9 sets · 47:00");
});

test("routine and Quick Add sets start rest on completion", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Explore the local demo" }).click();
  await page
    .getByRole("button", { name: "Start routine “Upper body”" })
    .click();
  const bench = page.locator(".exercise-card").first();
  const timer = page.getByRole("complementary", { name: "Rest timer" });
  await bench.getByLabel("Complete set 1").click();
  await expect(bench.locator(".logged")).toHaveCount(1);
  await expect(timer).toBeVisible();
  await timer.getByRole("button", { name: "Skip" }).click();

  await page.getByRole("button", { name: "Quick Add" }).click();
  const picker = page.getByRole("dialog", { name: "Quick Add" });
  await picker.getByRole("button", { name: /Barbell bench press/ }).click();
  const added = page.locator(".exercise-card").last();
  await added.getByLabel("Complete set 1").click();
  await expect(timer).toBeVisible();
  await timer.getByRole("button", { name: "Skip" }).click();
  await page.reload();
  await added.getByLabel("Complete set 2").click();
  await expect(added.locator(".logged")).toHaveCount(2);
  await expect(timer).toBeVisible();
});

test("typing reps completes the set once after a pause in typing", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-12-09T18:00:00Z") });
  await page.goto("/");
  await page.getByText("Explore the local demo").click();
  await page
    .getByRole("button", { name: "Start routine “Upper body”" })
    .click();
  const reps = page.getByLabel("Set 1 reps");
  const weight = page.getByLabel("Set 1 weight in lb");
  const logged = page.locator(".logged .record-value");
  await expect(reps).toHaveAttribute("placeholder", "10");
  await page.clock.pauseAt(new Date("2026-12-09T18:01:00Z"));
  await weight.fill("90");
  await page.clock.runFor(1000);
  await expect(logged).toHaveCount(0);
  await reps.fill("8");
  await weight.fill("92.5");
  await page.clock.runFor(1000);
  await expect(logged).toHaveCount(0);
  await reps.fill("9");
  await reps.clear();
  await page.clock.runFor(1000);
  await expect(logged).toHaveCount(0);
  await reps.fill("0");
  await page.clock.runFor(1000);
  await expect(logged).toHaveCount(0);
  await reps.fill("1");
  await page.clock.runFor(500);
  await reps.press("2");
  await page.clock.runFor(500);
  await expect(reps).toBeFocused();
  await expect(reps).toHaveValue("12");
  await page.clock.runFor(500);
  await expect(logged).toHaveText(["92.5", "12"]);
  await expect(page.getByLabel("Rest timer")).toBeVisible();
  await page.clock.resume();
  await page.getByLabel("Recorded set 1 options").click();
  await page.getByRole("menuitem", { name: "Undo completion" }).click();
  await page.getByRole("button", { name: "Undo set" }).click();
  await expect(reps).toHaveValue("12");
  await expect(reps).toBeEditable();
  await expect(page.getByLabel("Set 2 reps")).toBeDisabled();
  await page.clock.fastForward(2000);
  await expect(logged).toHaveCount(0);
  await expect(page.getByLabel("Rest timer")).toHaveCount(0);
});

test("a timed set keeps its stopwatch offline and fills editable seconds when stopped", async ({
  page,
  context,
}) => {
  const start = new Date("2026-12-09T18:00:00Z");
  await page.clock.setFixedTime(start);
  await page.goto("/");
  await page.getByText("Explore the local demo").click();
  await page
    .getByRole("button", { name: "Start routine “Upper body”" })
    .click();
  await expect(
    page.getByRole("button", { name: /start stopwatch/i }),
  ).toHaveCount(0);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await context.setOffline(true);
  await page.getByRole("button", { name: "Quick Add" }).click();
  await page.getByRole("button", { name: /Weighted plank/ }).click();
  const plank = page
    .locator(".exercise-card")
    .filter({ hasText: "Weighted plank" });
  const weight = plank.getByLabel("Set 1 weight in lb");
  const seconds = plank.getByLabel("Set 1 seconds");
  const startButton = plank.getByRole("button", { name: /Start stopwatch/ });
  await expect(startButton).toHaveCount(1);
  await expect(weight).toHaveValue("45");
  await weight.fill("");
  await seconds.fill("9");
  await startButton.click();
  const stopwatch = page.getByRole("dialog", { name: "Weighted plank" });
  const elapsed = stopwatch.getByRole("timer", {
    name: "Stopwatch elapsed time",
  });
  await expect(stopwatch.getByText("Set 1", { exact: true })).toBeVisible();
  await expect(elapsed).toHaveText("0:00");
  const viewport = page.viewportSize();
  expect(await stopwatch.boundingBox()).toEqual({ x: 0, y: 0, ...viewport });
  await expect(
    page.getByRole("navigation", { name: "Mobile navigation" }),
  ).toHaveCount(0);
  await page.clock.setFixedTime(new Date(start.getTime() + 42000));
  await expect(elapsed).toHaveText("0:42");
  await page.reload();
  await expect(elapsed).toHaveText("0:42");
  await stopwatch.getByRole("button", { name: "Stop stopwatch" }).click();
  await expect(stopwatch).toHaveCount(0);
  await expect(seconds).toBeEditable();
  await expect(seconds).toHaveValue("42");
  await expect(plank.getByLabel("Set 2 seconds")).toHaveValue("");
  await expect(plank.getByLabel("Set 2 seconds")).toBeDisabled();
  await expect(page.getByLabel("Rest timer")).toHaveCount(0);
  await page.reload();
  await expect(seconds).toHaveValue("42");
  await expect(weight).toHaveValue("");
  await expect(startButton).toHaveAccessibleName("Start stopwatch for set 1");
  await plank.getByLabel("Complete set 1").click();
  await expect(plank.locator(".logged .record-value")).toHaveText(["0", "42"]);
  await expect(page.getByLabel("Rest timer")).toBeVisible();
  await expect(startButton).toHaveAccessibleName("Start stopwatch for set 2");
  await startButton.click();
  await expect(stopwatch.getByText("Set 2", { exact: true })).toBeVisible();
  await page.clock.setFixedTime(new Date(start.getTime() + 57000));
  await stopwatch.getByRole("button", { name: "Stop stopwatch" }).click();
  await expect(plank.getByLabel("Set 2 seconds")).toHaveValue("15");
  await expect(plank.getByLabel("Set 3 seconds")).toHaveValue("");
  await expect(plank.getByLabel("Remove set row 3")).toBeDisabled();
  await plank.getByLabel("Complete set 2").click();
  await plank.getByLabel("Remove set row 3").click();
  await expect(startButton).toHaveCount(0);
});

test("only offers a routine update while the exercise order differs", async ({
  page,
}) => {
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Explore the local demo").click();
  await button("Start routine “Upper body”").click();
  const finish = button("Finish Workout");
  const prompt = page.getByRole("dialog", { name: "Finish workout?" });
  await finish.click();
  await expect(prompt).toBeVisible();
  await expect(prompt.getByRole("checkbox")).toHaveCount(0);
  await button("Cancel").click();

  await page.getByLabel("Set 1 weight in lb").fill("90");
  await button("Complete set 1").click();
  await button("Add set").click();
  const move = async (name: string) => {
    await button("Options for Barbell bench press").click();
    await page.getByRole("menuitem", { name }).click();
  };
  await move("Move down");
  await finish.click();
  await expect(prompt.getByRole("checkbox")).not.toBeChecked();
  await expect(prompt.getByRole("listitem")).toHaveText([
    "Reordered exercises · #1 Seated cable row, #2 Barbell bench press",
  ]);
  await button("Cancel").click();
  await move("Move up");
  await finish.click();
  await expect(prompt).toBeVisible();
  await expect(prompt.getByRole("checkbox")).toHaveCount(0);
  await expect(prompt.getByRole("list")).toHaveCount(0);
});

test("finishing can update the source routine or leave it as it was", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Explore the local demo" }).click();
  const startUpper = page.getByRole("button", {
    name: "Start routine “Upper body”",
  });
  const first = page.locator(".exercise-card").first();
  const finish = page.getByRole("button", {
    name: "Finish Workout",
    exact: true,
  });
  const prompt = page.getByRole("dialog", { name: "Finish workout?" });
  const save = prompt.getByRole("checkbox", { name: /Update “Upper body”/ });
  const minimize = page.getByRole("button", { name: "Minimize exercise" });
  await startUpper.click();
  await minimize.click();
  const rowHeader = page.getByRole("button", {
    name: "Seated cable row",
    exact: true,
  });
  await expect(
    first.getByRole("button", { name: "Barbell bench press", expanded: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: "Overhead press",
      expanded: false,
      exact: true,
    }),
  ).toBeVisible();
  await expect(rowHeader).toHaveAttribute("aria-expanded", "false");
  await rowHeader.locator(".thumbnail").click();
  await expect(rowHeader).toHaveAttribute("aria-expanded", "true");
  await page.reload();
  await expect(rowHeader).toHaveAttribute("aria-expanded", "true");
  await rowHeader.press("Enter");
  await expect(rowHeader).toHaveAttribute("aria-expanded", "false");
  await page.getByRole("button", { name: "Quick Add" }).click();
  await page.getByRole("button", { name: /Weighted plank/ }).click();
  const plank = page
    .locator(".exercise-card")
    .filter({ hasText: "Weighted plank" });
  await first.getByRole("button", { name: "Add set" }).click();
  await expect(first.getByLabel("Set 4 weight in lb")).toHaveValue("100");
  await expect(first.getByLabel("Set 4 reps")).toHaveValue("");
  await finish.click();
  await expect(prompt.getByRole("listitem")).toHaveText([
    "Added Weighted plank at position 4",
  ]);
  await expect(save).not.toBeChecked();
  await save.check();
  await prompt.getByRole("button", { name: "Cancel" }).click();
  await expect(plank).toBeVisible();
  await finish.click();
  await expect(save).not.toBeChecked();
  await save.check();
  await prompt.getByRole("button", { name: "Save routine and finish" }).click();
  await expect(startUpper).toBeVisible();
  await page.reload();
  await startUpper.click();
  await minimize.click();
  await expect(plank).toBeVisible();
  await expect(first.getByLabel("Set 4 reps")).toHaveCount(0);
  await first.getByLabel("Complete set 1", { exact: true }).click();
  await plank.getByLabel("Options for Weighted plank").click();
  await page.getByRole("menuitem", { name: "Remove exercise" }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(plank).toHaveCount(0);
  await finish.click();
  await expect(prompt.getByRole("listitem")).toHaveText([
    "Removed Weighted plank from position 4",
  ]);
  await prompt
    .getByRole("button", { name: "Finish workout", exact: true })
    .click();
  await startUpper.click();
  await minimize.click();
  await expect(plank).toBeVisible();
  await expect(first.getByLabel("Set 2 reps")).toHaveCount(0);
});

test("logs suggested and manual sets offline, restores drafts, resumes hidden exercises and corrects history", async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.getByRole("button", { name: "Explore the local demo" }).click();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  await page
    .getByRole("button", { name: "Start routine “Upper body”" })
    .click();
  const card = page.locator(".exercise-card").first();
  await expect(card.getByLabel("Set 1 weight in lb")).toHaveValue("100");
  await card
    .getByRole("button", { name: "Complete set 1", exact: true })
    .click();
  await expect(page.getByLabel("Rest timer")).toBeVisible();
  await card.getByLabel("Set 2 weight in lb").fill("82.5");
  await expect(card.getByLabel("Set 3 weight in lb")).toHaveValue("82.5");
  await card
    .getByRole("button", { name: "Complete set 2", exact: true })
    .click();
  await card.getByLabel("Set 3 weight in lb").fill("0");
  await card.getByLabel("Set 3 reps").fill("12");
  await card.getByLabel("Set 3 reps").press("Enter");
  await expect(card.locator(".logged")).toHaveCount(3);
  await card.getByRole("button", { name: "Add set" }).click();
  const addedWeight = card.getByLabel("Set 4 weight in lb");
  await expect(addedWeight).toHaveValue("0");
  await addedWeight.tap();
  await page.keyboard.insertText("45");
  await expect(addedWeight).toHaveValue("45");
  await card.getByRole("button", { name: "Add set" }).click();
  await expect(card.getByLabel("Set 5 weight in lb")).toHaveValue("45");
  await addedWeight.fill("47.5");
  await expect(card.getByLabel("Set 5 weight in lb")).toHaveValue("47.5");
  await page.reload();
  await expect(addedWeight).toHaveValue("47.5");
  await expect(page.getByLabel("Rest timer")).toBeVisible();
  await card.getByLabel("Options for Barbell bench press").click();
  await page
    .getByRole("menuitem", { name: "Hide from current workout" })
    .click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.locator(".exercise-name")).toHaveText("Seated cable row");
  await page.getByRole("button", { name: "Minimize exercise" }).click();
  await expect(page.locator(".exercise-card")).toHaveCount(2);
  await page.reload();
  await expect(page.locator(".exercise-card")).toHaveCount(2);
  await page
    .getByRole("button", { name: "Finish Workout", exact: true })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Finish workout?" }),
  ).toContainText("Entries in unfinished sets will be discarded.");
  await expect(page.getByRole("dialog").getByRole("checkbox")).toHaveCount(0);
  await page
    .getByRole("dialog", { name: "Finish workout?" })
    .getByRole("button", { name: "Finish workout", exact: true })
    .click();
  await expect(page.getByLabel("Rest timer")).toHaveCount(0);
  await page
    .getByRole("button", { name: /Options for “Upper body”/ })
    .first()
    .click();
  await page.getByRole("menuitem", { name: "Resume", exact: true }).click();
  await expect(card.locator(".logged")).toHaveCount(3);
  await card.getByLabel("Recorded set 1 options").click();
  await page.getByRole("menuitem", { name: "Correct set" }).click();
  const weight = page.getByLabel("Weight (lb)", { exact: true });
  await weight.click();
  await weight.press("Tab");
  await page.keyboard.insertText("12");
  const reps = page.getByLabel("Reps", { exact: true });
  await expect(reps).toHaveValue("12");
  await reps.press("Shift+Tab");
  await page.keyboard.insertText("95");
  await expect(weight).toHaveValue("95");
  await page.getByRole("button", { name: "Save correction" }).click();
  await expect(card.locator(".logged").first()).toContainText("95");
  await expect(page.getByLabel("Rest timer")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Finish Workout", exact: true })
    .click();
  await page
    .getByRole("dialog", { name: "Finish workout?" })
    .getByRole("button", { name: "Finish workout", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Start routine “Upper body”" })
    .click();
  for (const n of [1, 2, 3]) {
    await expect(card.getByLabel(`Set ${n} weight in lb`)).toHaveValue("0");
  }
  await expect(card.getByLabel("Set 1 reps")).toHaveAttribute(
    "placeholder",
    "12",
  );
  await expect(card.getByLabel("Set 2 reps")).toHaveAttribute(
    "placeholder",
    "9",
  );
  expect(errors).toEqual([]);
});
test("edits exercises and routines and uses timed rows", async ({ page }) => {
  await page.goto("/");
  await page.getByText("Explore the local demo").click();
  const nav = page.getByRole("navigation", { name: "Mobile navigation" });
  await nav.getByRole("button", { name: "Exercises" }).click();
  const header = page.getByRole("banner");
  await header.getByRole("button", { name: "New exercise" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Side plank");
  await page.getByLabel("Subtitle").fill("  Elbow under shoulder  ");
  const tracking = page.getByRole("group", { name: "Tracking type" });
  await expect(
    tracking.getByRole("button", { name: "Repetitions" }),
  ).toHaveAttribute("aria-pressed", "true");
  await tracking.getByRole("button", { name: "Timed (seconds)" }).click();
  await page.getByLabel("Rest override (seconds)").fill("1");
  await page.getByRole("button", { name: "Save exercise" }).click();
  await nav.getByRole("button", { name: "Routines" }).click();
  await header.getByRole("button", { name: "New routine" }).click();
  await page.getByLabel("Routine name").fill("Core");
  await page.getByText("Add exercise", { exact: true }).click();
  await page.getByRole("button", { name: /Side plank/ }).click();
  await page.getByText("Add exercise", { exact: true }).click();
  await page.getByRole("button", { name: /Back squat/ }).click();
  const editor = page.getByRole("dialog", { name: "New routine" });
  await expect(editor.getByRole("spinbutton")).toHaveCount(0);
  const squat = editor
    .locator(".editor-entry")
    .filter({ hasText: "Back squat" });
  await squat.getByLabel("Move exercise up").click();
  await expect(squat.getByLabel("Move exercise up")).toBeDisabled();
  await squat.getByLabel("Move exercise down").click();
  await expect(squat.getByLabel("Move exercise down")).toBeDisabled();
  await squat.getByLabel("Remove routine entry").click();
  await expect(squat).toHaveCount(0);
  await page.getByRole("button", { name: "Save routine" }).click();
  await page
    .locator(".routine-card")
    .filter({ hasText: "Core" })
    .getByText("Start routine")
    .click();
  const heading = page.locator(".exercise-name");
  await expect(heading.locator("small")).toHaveText("Elbow under shoulder");
  await expect(page.getByLabel("Set 1 weight in lb")).toHaveValue("");
  await page.getByLabel("Set 1 seconds").fill("45");
  await page.getByLabel("Set 1 seconds").press("Tab");
  await expect(page.locator(".logged")).toHaveCount(1);
  await expect(page.getByLabel("Rest timer")).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".logged")).toHaveCount(1);
  await expect(page.getByLabel("Rest timer")).toHaveCount(0);
  await page.getByLabel("Options for Side plank").click();
  await page.getByRole("menuitem", { name: "Notes and history" }).click();
  const detail = page.getByRole("dialog", { name: "Side plank", exact: true });
  await detail.getByRole("button", { name: "Edit exercise" }).click();
  await expect(
    tracking.getByRole("button", { name: "Timed (seconds)" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Subtitle")).toHaveValue("Elbow under shoulder");
  await page.getByLabel("Subtitle").fill(" ");
  await page.getByRole("button", { name: "Save exercise" }).click();
  await detail.getByRole("button", { name: "Close dialog" }).click();
  await expect(heading).toHaveText("Side plank");
  await expect(heading.locator("small")).toHaveCount(0);
});
test("foreground expiry schedules the audio chime offline with notifications denied", async ({
  page,
  context,
}) => {
  const start = new Date("2026-12-04T18:00:00Z");
  await page.clock.setFixedTime(start);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Browser.setPermission", {
    browserContextId: (await cdp.send("Target.getTargetInfo")).targetInfo
      .browserContextId,
    permission: { name: "notifications" },
    setting: "denied",
    origin: "http://127.0.0.1:4173",
  });
  await page.addInitScript(() => {
    const original = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (time) {
      document.documentElement.dataset.tones = String(
        Number(document.documentElement.dataset.tones ?? 0) + 1,
      );
      return original.call(this, time);
    };
  });
  await page.goto("/");
  await page.getByText("Explore the local demo").click();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  expect(await page.evaluate(() => Notification.permission)).toBe("denied");
  const nav = page.getByRole("navigation", { name: "Mobile navigation" });
  await nav.getByRole("button", { name: "Settings" }).click();
  const rest = page.getByLabel("Default rest (seconds)");
  await rest.fill("2");
  await rest.press("Tab");
  await expect(page.getByText("Rest duration saved.")).toBeVisible();
  await page.reload();
  await expect(rest).toHaveValue("2");
  await nav.getByRole("button", { name: "Workout", exact: true }).click();
  await page
    .getByRole("button", { name: "Start routine “Upper body”" })
    .click();
  const card = page.locator(".exercise-card").first();
  await card.getByLabel("Complete set 1").click();
  const timer = page.getByLabel("Rest timer");
  await timer.getByRole("button", { name: "+15s" }).click();
  await expect(timer).toContainText(/0:1[67]/);
  await timer.getByRole("button", { name: "Skip" }).click();
  await expect(timer).toHaveCount(0);
  await card.getByLabel("Complete set 2").click();
  await expect(timer).toBeVisible();
  await page.getByRole("button", { name: "Quick Add" }).click();
  const picker = page.getByRole("dialog", { name: "Quick Add" });
  await expect(picker.getByRole("timer")).toContainText("0:02");
  await page.clock.setFixedTime(new Date(start.getTime() + 2000));
  await expect(picker.getByRole("timer")).toHaveCount(0);
  await picker.getByRole("button", { name: "Close dialog" }).click();
  await expect(timer).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => document.documentElement.dataset.tones))
    .toBe("2");
  await page.reload();
  await expect(card.locator(".logged")).toHaveCount(2);
  await expect(timer).toHaveCount(0);
  expect(
    await page.evaluate(() => document.documentElement.dataset.tones),
  ).toBeUndefined();
});
test("one tagged workout notification follows rest changes and closes when the workout finishes", async ({
  page,
  context,
}) => {
  const start = new Date("2026-12-04T18:00:00Z");
  await page.clock.setFixedTime(start);
  await context.grantPermissions(["notifications"]);
  await page.goto("/");
  await page.getByText("Explore the local demo").click();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  const notifications = () =>
    page.evaluate(async () =>
      (
        await (
          await navigator.serviceWorker.ready
        ).getNotifications({ tag: "jacked-workout" })
      ).map(({ title, body, icon, silent }) => ({ title, body, icon, silent })),
    );
  const workoutActive = {
    title: "Workout active",
    body: "",
    icon: "",
    silent: true,
  };
  await page
    .getByRole("button", { name: "Start routine “Upper body”" })
    .click();
  await expect.poll(notifications).toEqual([workoutActive]);
  const first = page.locator(".exercise-card").first();
  await first.getByLabel("Complete set 1").click();
  await expect
    .poll(notifications)
    .toMatchObject([{ body: expect.stringContaining("Rest ends at") }]);
  const before = await notifications();
  await page.getByRole("button", { name: "+15s" }).click();
  await expect.poll(notifications).not.toEqual(before);
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await expect.poll(notifications).toEqual([workoutActive]);
  await first.getByLabel("Complete set 2").click();
  await expect
    .poll(notifications)
    .toMatchObject([{ body: expect.stringContaining("Rest ends at") }]);
  await page.clock.setFixedTime(new Date(start.getTime() + 90_000));
  await expect
    .poll(notifications)
    .toEqual([{ ...workoutActive, silent: false }]);
  await page
    .getByRole("button", { name: "Finish Workout", exact: true })
    .click();
  await page
    .getByRole("dialog", { name: "Finish workout?" })
    .getByRole("button", { name: "Finish workout", exact: true })
    .click();
  await expect.poll(notifications).toEqual([]);
});

test("deleting a workout requires confirmation and only stops the selected session", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Explore the local demo" }).click();
  await page
    .getByRole("button", { name: "Start routine “Upper body”" })
    .click();
  await page
    .locator(".exercise-card")
    .first()
    .getByLabel("Complete set 1")
    .click();
  await page.getByRole("button", { name: "Minimize exercise" }).click();
  const nav = page.getByRole("navigation", { name: "Mobile navigation" });
  await nav.getByRole("button", { name: "Saved", exact: true }).click();
  const lower = page.locator(".saved-item").filter({ hasText: "Lower body" });
  const confirm = page.getByRole("dialog", { name: "Delete workout?" });
  const lowerOptions = lower.getByRole("button", { name: /Options for/ });
  const deleteItem = page.getByRole("menuitem", { name: "Delete workout" });
  await lowerOptions.click();
  await deleteItem.click();
  await expect(confirm).toContainText("Lower body");
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(lower).toHaveCount(1);
  await lowerOptions.click();
  await deleteItem.click();
  await confirm
    .getByRole("button", { name: "Delete workout", exact: true })
    .click();
  await expect(lower).toHaveCount(0);
  await expect(page.getByLabel("Rest timer")).toBeVisible();
  await nav.getByRole("button", { name: "Workout", exact: true }).click();
  await page
    .getByRole("button", { name: "Delete Workout", exact: true })
    .click();
  await expect(confirm).toContainText("Upper body");
  await page.keyboard.press("Escape");
  await expect(page.locator(".logged")).toHaveCount(1);
  await page
    .getByRole("button", { name: "Delete Workout", exact: true })
    .click();
  await confirm
    .getByRole("button", { name: "Delete workout", exact: true })
    .click();
  await expect(page.getByLabel("Rest timer")).toHaveCount(0);
  await expect(
    page
      .getByRole("banner")
      .getByRole("button", { name: "Start empty workout" }),
  ).toBeVisible();
  await page.reload();
  await expect(page.locator(".saved-item")).toHaveCount(1);
  await expect(page.locator(".saved-item")).toContainText("9 sets");
  await expect(
    page.getByRole("button", { name: "Start routine “Lower body”" }),
  ).toBeVisible();
});
