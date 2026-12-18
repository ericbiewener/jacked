import { expect, test } from "@playwright/test";

test("builds a combo offline and starts its current routines in order from the schedule", async ({
  page,
  context,
}) => {
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const manage = async (name: string, action = "Edit routine") => {
    await button(`Manage ${name}`).click();
    await page.getByRole("menuitem", { name: action }).click();
  };
  await button("Explore the local demo").click();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await button("Routines").click();
  await button("New routine").click();
  await button("Combo routine").click();
  await page.getByLabel("Routine name").fill("Full body");
  const save = button("Save combo routine");
  await expect(save).toBeDisabled();
  await button("Add Lower body").click();
  await expect(save).toBeEnabled();
  await button("Add Upper body").click();
  await button("Move Upper body up").click();
  await save.click();
  const combo = page.getByRole("article").filter({
    has: page.getByRole("heading", { name: "Full body", exact: true }),
  });
  await expect(combo).toContainText("Upper body → Lower body");
  await expect(combo).toContainText("Combo · 6 exercises");

  await manage("Full body");
  await expect(button("Add Full body")).toHaveCount(0);
  await button("Add Upper body").click();
  await page
    .getByRole("group", { name: "Routine 1: Upper body" })
    .getByLabel("Remove routine entry")
    .click();
  await save.click();
  await expect(combo).toContainText("Lower body → Upper body");

  await manage("Lower body");
  await page.getByLabel("Routine name").fill("Legs");
  await page
    .getByRole("group", { name: /Weighted plank/ })
    .getByLabel("Remove routine entry")
    .click();
  await button("Save routine").click();
  await expect(combo).toContainText("Legs → Upper body");
  await expect(combo).toContainText("Combo · 5 exercises");
  await expect(combo).not.toContainText("Weighted plank");

  await button("Workout").click();
  await expect(
    page.locator(".routine-tile").filter({ hasText: "Full body" }),
  ).toContainText("Combo · 5 exercises");
  await button("Edit day plan").click();
  await page.getByLabel("Planned workout").selectOption({ label: "Full body" });
  await button("Save plan").click();
  await expect(button("Start Full body")).toBeVisible();
  await page.reload();
  await button("Start Full body").click();
  await button("Minimize exercise").click();
  await expect(page.locator(".exercise-name")).toHaveText([
    "Back squat",
    "Romanian deadlift",
    "Barbell bench press",
    "Seated cable row",
    "Overhead press",
  ]);
  await button("Finish Workout").click();
  const finish = page.getByRole("dialog", { name: "Finish workout?" });
  await expect(finish).not.toContainText("Update");
  await finish
    .getByRole("checkbox", { name: /Save this workout as a new routine/ })
    .check();
  await finish.getByLabel("Routine name").fill("Snapshot");
  await button("Save routine and finish").click();

  await button("Routines").click();
  await manage("Legs", "Delete routine");
  const confirm = page.getByRole("dialog", { name: "Delete routine?" });
  await expect(confirm).toContainText("Full body");
  await confirm.getByRole("button", { name: "Delete routine" }).click();
  await expect(combo).toContainText("Combo · 3 exercises");
  await expect(combo).not.toContainText("Back squat");
  await expect(
    page.getByRole("article").filter({ hasText: "Snapshot" }),
  ).toContainText("Back squat");
});

test("customizes one linked routine offline, credits PT, and drops pairings when the source is removed", async ({
  page,
  context,
}) => {
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const manage = async (name: string, action = "Edit routine") => {
    await button(`Manage ${name}`).click();
    await page.getByRole("menuitem", { name: action }).click();
  };
  const card = (name: string) =>
    page.getByRole("article").filter({
      has: page.getByRole("heading", { name, exact: true }),
    });
  await button("Explore the local demo").click();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await button("Exercises").click();
  await page.getByRole("button", { name: /Weighted plank/ }).click();
  await button("Edit exercise").click();
  await page.getByRole("switch", { name: /Physical therapy/ }).click();
  await button("Save exercise").click();
  await button("Close dialog").click();
  await button("Routines").click();
  await button("New routine").click();
  await button("Combo routine").click();
  await page.getByLabel("Routine name").fill("Upper + PT");
  await button("Add Upper body").click();
  const bench = page.getByRole("group", {
    name: "Barbell bench press",
    exact: true,
  });
  await bench.getByRole("button", { name: "Create superset" }).click();
  await expect(button("Remove Barbell bench press from superset")).toHaveCount(
    0,
  );
  await button("PT only").click();
  await expect(button("Back squat")).toHaveCount(0);
  await page.getByRole("button", { name: /^Weighted plank/ }).click();
  await button("Add exercise").click();
  await button("PT only").click();
  await button("Back squat").click();
  await button("Move Back squat up").click();
  await page
    .getByLabel("Rest after")
    .selectOption({ label: "3. Weighted plank" });
  await button("Save superset").click();
  await expect(bench).toContainText("Rest after Weighted plank");
  await button("Save combo routine").click();
  const combo = card("Upper + PT");
  const triple = "Barbell bench press + Back squat + Weighted plank";
  await expect(combo).toContainText(triple);
  await page.reload();
  await expect(combo).toContainText(triple);
  await expect(card("Upper body")).not.toContainText("Weighted plank");
  await manage("Upper + PT", "Duplicate routine");
  await manage("Upper + PT (copy)");
  await bench.getByRole("button", { name: "Reset" }).click();
  await button("Save combo routine").click();
  await expect(card("Upper + PT (copy)")).not.toContainText("Weighted plank");
  await expect(combo).toContainText(triple);
  await manage("Upper + PT");
  await bench.getByRole("button", { name: "Edit superset" }).click();
  await page.getByLabel("Rest after").selectOption({ label: "Off" });
  await button("Save superset").click();
  await button("Save combo routine").click();
  await combo.getByRole("button", { name: "Start routine" }).click();
  const group = page.getByRole("article", { name: "Superset" });
  await expect(group).toContainText("Rest off");
  await group
    .getByRole("region", { name: "Round 1" })
    .getByRole("region", { name: "Weighted plank" })
    .getByLabel("Complete set 1")
    .click();
  await expect(page.getByLabel("Rest timer")).toHaveCount(0);
  await button("Minimize exercise").click();
  await button("PT").click();
  await expect(page.getByText("1 set in Upper + PT")).toBeVisible();
  await button("Routines").click();
  await manage("Upper body");
  await page
    .getByRole("group", { name: /Exercise 1: Barbell bench press/ })
    .getByLabel("Remove routine entry")
    .click();
  await button("Save routine").click();
  await expect(combo).toContainText("Combo · 2 exercises");
  await expect(combo).not.toContainText("Weighted plank");
  await manage("Upper body");
  await button("Add exercise").click();
  await page.getByRole("button", { name: /Barbell bench press/ }).click();
  await button("Save routine").click();
  await expect(combo).toContainText("Combo · 3 exercises");
  await expect(combo).not.toContainText("Weighted plank");
  await button("Workout").click();
  await expect(group).toHaveCount(1);
  await button("PT").click();
  await expect(page.getByText("1 set in Upper + PT")).toBeVisible();
});
