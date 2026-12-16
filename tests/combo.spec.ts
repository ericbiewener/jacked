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
  await button("Add Lower body").click();
  const save = button("Save combo routine");
  await expect(save).toBeDisabled();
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
