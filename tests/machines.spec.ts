import { expect, test } from "@playwright/test";

test("sets, suggestions and history stay with the chosen machine offline", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 360, height: 720 });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const weight = page.getByLabel("Set 1 weight in lb");
  const reps = page.getByLabel("Set 1 reps");
  const history = page.getByRole("group", { name: "Machine history" });
  const openHistory = async () => {
    await button("Options for Seated cable row").click();
    await page.getByRole("menuitem", { name: "Notes and history" }).click();
  };
  await page.goto("/");
  await button("Explore the local demo").click();
  await button("Start routine “Upper body”").click();
  await expect(page.locator(".machine-options")).toHaveCount(0);
  await button("Next exercise").click();
  await expect(weight).toHaveValue("80");
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await openHistory();
  await button("Edit exercise").click();
  await button("Add machine").click();
  await page.getByLabel("Machine 1", { exact: true }).fill(" Life Fitness ");
  await button("Add machine").click();
  const second = page.getByLabel("Machine 2", { exact: true });
  await second.fill("life fitness");
  await button("Save exercise").click();
  await expect(page.getByRole("alert")).toContainText("different name");
  await second.fill("Cybex");
  await button("Save exercise").click();
  await expect(history.getByRole("button")).toHaveText([
    "Life Fitness",
    "Cybex",
    "No machine",
  ]);
  await expect(button("No machine")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".record")).toHaveCount(3);
  await button("Close dialog").click();

  await expect(button("Life Fitness")).toHaveAttribute("aria-pressed", "true");
  await expect(weight).toHaveValue("");
  await expect(reps).toHaveAttribute("placeholder", "—");
  await expect(page.getByLabel("Set 2 reps")).toHaveCount(0);
  await weight.fill("95");
  await button("Cybex").click();
  await expect(weight).toHaveValue("");
  await page.reload();
  await expect(button("Cybex")).toHaveAttribute("aria-pressed", "true");
  await button("Life Fitness").click();
  await expect(weight).toHaveValue("95");
  await reps.fill("8");
  await reps.press("Enter");
  await expect(page.locator(".logged")).toContainText("Life Fitness");
  await button("Add set").click();
  await page.getByLabel("Set 2 weight in lb").fill("90");
  await page.getByLabel("Set 2 reps").fill("6");
  await button("Complete set 2").click();
  await expect(page.locator(".logged")).toHaveCount(2);
  await button("Quick Add").click();
  await page.getByRole("button", { name: /^Seated cable row/ }).click();
  await button("Cybex").click();
  await weight.fill("55");
  await reps.fill("12");
  await reps.press("Enter");
  await expect(page.locator(".logged")).toContainText("Cybex");
  await openHistory();
  await expect(history.getByRole("button", { name: "Cybex" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator(".record strong")).toHaveText(["55 lb × 12 reps"]);
  await expect(page.locator(".last-session")).toContainText("55 lb");
  await button("Life Fitness").click();
  await expect(page.locator(".record strong")).toHaveText([
    "95 lb × 8 reps",
    "90 lb × 6 reps",
  ]);
  await expect(page.locator(".last-session")).toContainText("95 lb");
  await button("Edit exercise").click();
  await second.fill("Cybex row");
  await button("Save exercise").click();
  await expect(history).toContainText("Cybex row");
  await button("Close dialog").click();
  await button("Finish Workout").click();
  await button("Finish workout").click();

  await button("Start routine “Upper body”").click();
  await button("Next exercise").click();
  await expect(weight).toHaveValue("90");
  await expect(reps).toHaveAttribute("placeholder", "8");
  await expect(page.getByLabel("Set 2 reps")).toHaveAttribute(
    "placeholder",
    "6",
  );
  await button("Cybex row").click();
  await expect(weight).toHaveValue("55");
  await expect(reps).toHaveAttribute("placeholder", "12");
  await expect(page.getByLabel("Set 2 reps")).toHaveCount(0);
  await button("Complete set 1").click();
  await expect(page.locator(".logged .record-value")).toHaveText(["55", "12"]);
  await button("Life Fitness").click();
  await expect(page.locator(".logged")).toContainText("Cybex row");
  await expect(page.getByLabel("Set 2 weight in lb")).toHaveValue("90");
  await button("Complete set 2").click();
  await expect(page.locator(".logged-machine")).toHaveText([
    "Cybex row",
    "Life Fitness",
  ]);
});

test("assigns an older set to a machine and uses it in a superset", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/");
  await button("Explore the local demo").click();
  await button("Exercises").click();
  await page.getByRole("button", { name: /^Barbell bench press/ }).click();
  await button("Edit exercise").click();
  await button("Add machine").click();
  await page.getByLabel("Machine 1", { exact: true }).fill("Plate loaded");
  await button("Add machine").click();
  await page.getByLabel("Machine 2", { exact: true }).fill("Weight stack");
  await button("Save exercise").click();
  await button("Correct set 1").click();
  await button("Weight stack").click();
  await button("Save correction").click();
  await button("Weight stack").click();
  await expect(page.locator(".record strong")).toHaveText(["100 lb × 10 reps"]);
  await button("Close dialog").click();
  await button("Workout").click();
  await button("Start routine “Upper body”").click();
  await button("Options for Barbell bench press").click();
  await page.getByRole("menuitem", { name: "Create superset" }).click();
  await button("2. Seated cable row").click();
  await button("Save superset").click();
  const bench = page
    .getByRole("region", { name: "Barbell bench press" })
    .first();
  await expect(bench.getByLabel("Set 1 weight in lb")).toHaveValue("");
  await button("Weight stack").click();
  await expect(bench.getByLabel("Set 1 weight in lb")).toHaveValue("100");
  await bench.getByLabel("Complete set 1").click();
  await expect(bench.locator(".logged-machine")).toHaveText("Weight stack");

  await bench.getByRole("button", { name: "Barbell bench press" }).click();
  await button("Edit exercise").click();
  await button("Remove machine 2").click();
  await button("Save exercise").click();
  await expect(button("Weight stack (removed)")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator(".record")).toHaveCount(2);
  await button("Close dialog").click();
  await expect(bench.locator(".logged-machine")).toHaveText(
    "Weight stack (removed)",
  );
  await page
    .getByRole("region", { name: "Seated cable row" })
    .first()
    .getByLabel("Complete set 1")
    .click();
  await expect(button("Plate loaded")).toHaveAttribute("aria-pressed", "true");
  const next = page.getByRole("region", { name: "Barbell bench press" }).nth(1);
  await expect(next.getByLabel("Set 2 weight in lb")).toHaveValue("");
  await expect(next.getByLabel("Set 2 reps")).toHaveAttribute(
    "placeholder",
    "—",
  );
});
