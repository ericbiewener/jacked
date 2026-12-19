import { expect, type Page, test } from "@playwright/test";
import type { Snapshot } from "../src/data/store";

async function stallNextJournalWrite(page: Page) {
  // Keep the native transaction pending between the read and the journal mutation.
  await page.evaluate(() => {
    const get = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = function (key) {
      const request = get.call(this, key);
      if (this.name === "journals" && this.transaction.mode === "readwrite") {
        IDBObjectStore.prototype.get = get;
        request.addEventListener("success", (event) => {
          event.stopImmediatePropagation();
          document.documentElement.dataset.saving = "true";
          const hold = () => {
            this.getKey(key).onsuccess = hold;
          };
          hold();
        });
      }
      return request;
    };
  });
}

test("an older workout draft keeps its suggested load and starts rest on completion", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByText("Explore the local demo").click();
  await page
    .getByRole("button", { name: "Start routine “Upper body”" })
    .click();
  const card = page.locator(".exercise-card").first();
  await expect(card.getByLabel("Set 1 weight in lb")).toHaveValue("100");
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("jacked-training-v1");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction("journals", "readwrite");
          const owner = sessionStorage.getItem("jacked.demo");
          if (!owner) throw Error("Missing demo account.");
          const journals = tx.objectStore("journals");
          const get = journals.get(owner);
          get.onsuccess = () => {
            const s = get.result as Snapshot;
            delete s.cacheVersion;
            for (const journal of [s.data, s.base]) {
              Reflect.deleteProperty(journal, "exercise_machines");
              for (const record of Object.values(journal.completed_sets))
                Reflect.deleteProperty(record, "machine_id");
            }
            const [occ] = Object.keys(s.local.sections);
            Reflect.deleteProperty(s.local.sections[occ], "machineId");
            s.local.sections[occ].rows[1].weight = "";
            Object.assign(s.data.occurrences[occ], { ignore_rest_timer: true });
            s.conflicts.push({
              table: "occurrences",
              id: occ,
              field: "ignore_rest_timer",
              mine: true,
              theirs: false,
            });
            journals.put(s, owner);
          };
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
  await page.reload();
  await expect(card.getByLabel("Set 1 weight in lb")).toHaveValue("100");
  await expect(
    page.getByText("Resolve conflicting changes in Settings."),
  ).toHaveCount(0);
  await card.getByLabel("Complete set 1").click();
  await expect(card.locator(".logged .record-value")).toHaveText(["100", "10"]);
  await expect(page.getByLabel("Rest timer")).toBeVisible();
});

test("a suspended tab releases an unfinished journal save and resumes it once", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await page.getByText("Explore the local demo").click();
  await page
    .getByRole("button", { name: "Start routine “Upper body”" })
    .click();
  const owner = await page.evaluate(() =>
    sessionStorage.getItem("jacked.demo"),
  );
  if (!owner) throw Error("Missing demo owner");
  const tab = await context.newPage();
  await tab.addInitScript(
    (owner) => sessionStorage.setItem("jacked.demo", owner),
    owner,
  );
  await tab.goto("/");
  const otherCard = tab.locator(".exercise-card").first();
  await expect(otherCard.getByLabel("Set 3 reps")).toBeVisible();

  await stallNextJournalWrite(tab);
  await otherCard.getByRole("button", { name: "Add set" }).click();
  await expect(tab.locator("html")).toHaveAttribute("data-saving", "true");

  const card = page.locator(".exercise-card").first();
  await card.getByLabel("Complete set 1").click();
  await page.waitForFunction(() =>
    Object.keys(localStorage).some((k) => k.startsWith("jacked.set.")),
  );
  await page.reload();
  await expect(
    page.getByText("Opening the journal on this device…"),
  ).toBeVisible();
  await tab.evaluate(() => document.dispatchEvent(new Event("freeze")));
  try {
    await expect(card.locator(".logged")).toHaveCount(1);
    await card.getByLabel("Complete set 2").click();
    await expect(card.locator(".logged")).toHaveCount(2);
  } finally {
    await tab.evaluate(() => document.dispatchEvent(new Event("resume")));
  }
  await expect(card.getByLabel("Set 4 reps")).toBeVisible();
  await page.reload();
  await expect(card.locator(".logged")).toHaveCount(2);
  await expect(card.getByLabel("Set 4 reps")).toBeVisible();
  await expect(card.getByLabel("Set 5 reps")).toHaveCount(0);
});

test("retry reconnects to device storage after an open request stalls", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByText("Explore the local demo").click();
  await page
    .getByRole("button", { name: "Start routine “Upper body”" })
    .click();
  const card = page.locator(".exercise-card").first();
  await card.getByLabel("Complete set 1").click();
  await expect(card.locator(".logged")).toHaveCount(1);
  await page.addInitScript(() => {
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (...args) {
      const request = open.apply(this, args);
      if (args[0] === "jacked-training-v1") {
        IDBFactory.prototype.open = open;
        request.addEventListener(
          "success",
          (event) => {
            event.stopImmediatePropagation();
            window.addEventListener(
              "release-storage",
              () => {
                request.dispatchEvent(new Event("success"));
              },
              { once: true },
            );
          },
          { once: true },
        );
      }
      return request;
    };
  });
  await page.reload();
  await expect(page.getByRole("alert")).toContainText(
    "Device storage stopped responding",
    { timeout: 12000 },
  );
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(card.locator(".logged")).toHaveCount(1);
  await page.evaluate(() => window.dispatchEvent(new Event("release-storage")));
  await card.getByLabel("Complete set 2").click();
  await expect(card.locator(".logged")).toHaveCount(2);
});

test("a stalled save times out and can be retried without duplicating the edit", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByText("Explore the local demo").click();
  await page
    .getByRole("button", { name: "Start routine “Upper body”" })
    .click();
  const card = page.locator(".exercise-card").first();
  const add = card.getByRole("button", { name: "Add set" });
  await stallNextJournalWrite(page);
  await add.click();
  await expect(page.getByRole("alert")).toContainText(
    "Device storage stopped responding",
    { timeout: 12000 },
  );
  await expect(card.getByLabel("Set 4 reps")).toHaveCount(0);
  await add.click();
  await expect(card.getByLabel("Set 4 reps")).toBeVisible();
  await page.reload();
  await expect(card.getByLabel("Set 4 reps")).toBeVisible();
  await expect(card.getByLabel("Set 5 reps")).toHaveCount(0);
});
