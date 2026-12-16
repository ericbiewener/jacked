import { expect, test } from "@playwright/test";

test("tags exercises offline, filters by group and removes tags without touching history", async ({
  page,
  context,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const filter = page.getByRole("group", { name: "Filter by muscle group" });
  const tags = page.getByRole("group", { name: "Muscle groups" });
  const bench = page.getByRole("button", { name: /^Barbell bench press/ });
  await page.goto("/");
  await button("Explore the local demo").click();
  await button("Exercises").click();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await bench.click();
  await button("Edit exercise").click();
  await expect(tags.getByRole("button")).toHaveText([
    "Chest",
    "Back",
    "Arms",
    "Legs",
    "Core",
    "Shoulders",
  ]);
  await button("Chest").click();
  await button("Arms").click();
  await button("Shoulders").click();
  await button("Save exercise").click();
  await expect(page.getByRole("dialog")).toContainText(
    "Chest · Arms · Shoulders",
  );
  await button("Close dialog").click();
  await button("New exercise").click();
  await page.getByLabel("Name", { exact: true }).fill("Cable curl");
  await button("Arms").click();
  await button("Save exercise").click();
  await expect(page.getByText("Cable curl")).toBeVisible();
  await page.reload();
  await expect(bench).toContainText("Chest · Arms · Shoulders");
  await filter.getByRole("button", { name: "Arms" }).click();
  const names = page.locator(".pick strong");
  await expect(names).toHaveText(["Barbell bench press", "Cable curl"]);
  const search = page.getByLabel("Search exercises");
  await search.fill("cable");
  await expect(names).toHaveText(["Cable curl"]);
  await search.clear();
  await button("Chest").click();
  await expect(names).toHaveText(["Barbell bench press"]);

  await button("Workout").click();
  await button("Start empty workout").click();
  await button("Quick Add").click();
  await button("Shoulders").click();
  await expect(names).toHaveText(["Barbell bench press"]);
  await bench.click();
  await expect(page.locator(".exercise-name")).toHaveText(
    "Barbell bench press",
  );
  await button("Minimize exercise").click();
  await button("Exercises").click();
  await button("Chest").click();
  await bench.click();
  await button("Edit exercise").click();
  for (const name of ["Arms", "Chest", "Shoulders"]) {
    await expect(button(name)).toHaveAttribute("aria-pressed", "true");
    await button(name).click();
  }
  await button("Save exercise").click();
  await expect(page.getByRole("dialog")).not.toContainText("Shoulders");
  await expect(
    page.getByRole("dialog").getByText("Last session"),
  ).toBeVisible();
  await button("Close dialog").click();
  await expect(page.getByText("No matches.")).toBeVisible();
  await button("All").click();
  await page.reload();
  await expect(bench).not.toContainText("Chest");
  await expect(filter.getByRole("button")).toHaveText(["All", "Arms"]);
});
