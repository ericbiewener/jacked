import { execFileSync } from "node:child_process";
import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { createClient, type Session } from "@supabase/supabase-js";
import type { Database, Json } from "../src/data/database.types";
import { machinesFor, saveMachines } from "../src/data/machines";
import { diff } from "../src/data/merge";
import {
  append,
  complete,
  displayWeight,
  emptyDevice,
  emptyJournal,
  finishWorkout,
  ids,
  type Journal,
  newExercise,
  sets,
  start,
} from "../src/data/model";

test("private Data API and two offline devices reconcile records and conflicts", async ({
  browser,
}) => {
  test.skip(
    !process.env.JACKED_LOCAL_SUPABASE,
    "Requires the local Supabase stack and a build pointed at it.",
  );
  test.setTimeout(120000);
  const env = JSON.parse(
    execFileSync("pnpm", ["exec", "supabase", "status", "-o", "json"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }),
  );
  const url = env.API_URL as string;
  if (new URL(url).hostname !== "127.0.0.1")
    throw Error("Integration tests require loopback Supabase.");
  const opts = { auth: { autoRefreshToken: false, persistSession: false } },
    admin = createClient<Database>(url, env.SERVICE_ROLE_KEY, opts);
  const users: string[] = [],
    contexts: BrowserContext[] = [];
  async function signup() {
    const email = `${ids()}@example.test`,
      password = ids();
    const created = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (created.error) throw created.error;
    users.push(created.data.user.id);
    const client = createClient<Database>(url, env.ANON_KEY, opts);
    const { data, error } = await client.auth.signInWithPassword({
      email,
      password,
    });
    if (error || !data.session) throw error;
    return { client, session: data.session };
  }
  async function checkSynced(page: Page) {
    await page
      .getByRole("navigation", { name: "Mobile navigation" })
      .getByRole("button", { name: "Settings" })
      .click();
    await expect(
      page.getByRole("main").getByRole("heading").first(),
    ).toHaveText("Account & sync");
    await expect(page.getByRole("status")).toHaveText("Synced");
  }
  async function device(session: Session) {
    const ctx = await browser.newContext({
      viewport: { width: 393, height: 851 },
      isMobile: true,
    });
    contexts.push(ctx);
    await ctx.addInitScript((s: Session) => {
      if (!localStorage.getItem("test-auth-initialized")) {
        localStorage.setItem("sb-127-auth-token", JSON.stringify(s));
        localStorage.setItem("test-auth-initialized", "1");
      }
    }, session);
    const page = await ctx.newPage();
    await page.goto("/");
    await checkSynced(page);
    await expect(
      page.getByRole("banner").getByRole("button", { name: "Synced" }),
    ).toHaveCount(0);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    return { page, ctx };
  }
  async function edit(page: Page, field: string, value: string) {
    await page
      .getByRole("navigation", { name: "Mobile navigation" })
      .getByRole("button", { name: "Exercises" })
      .click();
    await page.getByRole("button", { name: /Test press/ }).click();
    await page.getByLabel("Correct set 1").click();
    await page.getByLabel(field, { exact: true }).fill(value);
    await page.getByRole("button", { name: "Save correction" }).click();
    await expect(
      page.getByRole("dialog", { name: "Correct set 1" }),
    ).toHaveCount(0);
    await page
      .getByRole("button", { name: "Close dialog", exact: true })
      .click();
  }
  try {
    const a = await signup(),
      b = await signup(),
      owner = a.session.user.id;
    const local = { owner, data: emptyJournal(), local: emptyDevice() };
    const e = newExercise("Test press");
    local.data.exercises[e.id] = e;
    const machines = [
      { id: ids(), name: "Chest press A" },
      { id: ids(), name: "Chest press B" },
    ];
    saveMachines(local.data, e.id, [], machines);
    start(local, null, 100);
    const o = append(local, e, false, 102);
    Object.assign(local.local.sections[o].rows[1], {
      weight: "100",
      amount: "10",
    });
    complete(local, o, 1, false, 103);
    finishWorkout(local, 150);
    const set = sets(local.data, o)[0];
    const changes = diff(emptyJournal(), local.data).changes as Json;
    const create = await a.client.rpc("write_journal", {
      changes,
      expected_owner: owner,
      expected_revision: 0,
    });
    expect(create.error).toBeNull();
    expect(create.data).toBe(1);
    const stale = await a.client.rpc("write_journal", {
      changes,
      expected_owner: owner,
      expected_revision: 0,
    });
    expect(stale.data).toBe(-1);
    expect(
      (await b.client.from("exercises").select("*").eq("id", e.id)).data,
    ).toEqual([]);
    expect(
      (
        await b.client.rpc("write_journal", {
          changes,
          expected_owner: owner,
          expected_revision: 0,
        })
      ).error,
    ).toBeTruthy();
    expect(
      (
        await b.client.rpc("write_journal", {
          changes,
          expected_owner: b.session.user.id,
          expected_revision: 0,
        })
      ).error,
    ).toBeTruthy();
    const path = `${owner}/${ids()}`;
    const bucket = a.client.storage.from("exercise-images");
    expect(
      (await bucket.upload(path, new Blob(["image"], { type: "image/png" })))
        .error,
    ).toBeNull();
    expect(
      (await b.client.storage.from("exercise-images").download(path)).error,
    ).toBeTruthy();
    await bucket.remove([path]);
    const read = async () => {
      const result = await a.client.rpc("read_journal");
      if (result.error) throw result.error;
      return (result.data as unknown as { data: Journal }).data;
    };
    const weight = async () =>
      displayWeight((await read()).completed_sets[set.id].weight_kg, "lb");
    expect(machinesFor(await read(), e.id)).toMatchObject(machines);
    expect((await read()).completed_sets[set.id].machine_id).toBe(
      machines[0].id,
    );
    expect((await b.client.from("exercise_machines").select("*")).data).toEqual(
      [],
    );
    const first = await device(a.session),
      second = await device(a.session);
    await first.ctx.setOffline(true);
    await second.ctx.setOffline(true);
    await edit(first.page, "Weight (lb)", "105");
    await edit(second.page, "Reps", "8");
    await first.ctx.setOffline(false);
    await expect.poll(weight).toBe("105");
    await second.ctx.setOffline(false);
    await expect
      .poll(async () => (await read()).completed_sets[set.id].amount)
      .toBe(8);
    expect(await weight()).toBe("105");
    await first.page.reload();
    await checkSynced(first.page);
    await first.ctx.setOffline(true);
    await expect(first.page.getByRole("status")).toContainText("Offline");
    await second.ctx.setOffline(true);
    await edit(first.page, "Weight (lb)", "110");
    await edit(second.page, "Weight (lb)", "115");
    await first.ctx.setOffline(false);
    await expect.poll(weight).toBe("110");
    await second.ctx.setOffline(false);
    await second.page
      .getByRole("button", { name: "Resolve conflicting changes in Settings." })
      .click();
    await second.page.getByRole("button", { name: /This device/ }).click();
    await expect.poll(weight).toBe("115");
    await first.ctx.setOffline(true);
    const nav = first.page.getByRole("navigation", {
      name: "Mobile navigation",
    });
    await nav.getByRole("button", { name: "Workout", exact: true }).click();
    await first.page
      .getByRole("banner")
      .getByRole("button", { name: "Start empty workout" })
      .click();
    await first.page.getByRole("button", { name: "Quick Add" }).click();
    await first.page.getByRole("button", { name: /Test press/ }).click();
    const heading = first.page.locator(".exercise-name");
    await expect(heading).toHaveText("Test press");
    await first.page.getByLabel("Options for Test press").click();
    await first.page
      .getByRole("menuitem", { name: "Notes and history" })
      .click();
    const detail = first.page.getByRole("dialog", {
      name: "Test press",
      exact: true,
    });
    await detail.getByRole("button", { name: "Edit exercise" }).click();
    await first.page.getByLabel("Subtitle").fill("Neutral grip");
    await first.page
      .getByRole("button", { name: "Chest", exact: true })
      .click();
    await first.page.getByRole("button", { name: "Arms", exact: true }).click();
    await first.page.getByRole("switch", { name: /Physical therapy/ }).click();
    await first.page.getByRole("button", { name: "Save exercise" }).click();
    await detail.getByRole("button", { name: "Close dialog" }).click();
    await first.page.getByLabel("Complete set 1").click();
    await first.page.reload();
    await expect(heading.locator("small")).toHaveText("Neutral grip");
    await expect(first.page.locator(".logged")).toHaveCount(1);
    // Group the recorded occurrence with a second copy of the library exercise offline.
    await first.page.getByLabel("Options for Test press").click();
    await first.page.getByRole("menuitem", { name: "Create superset" }).click();
    const group = first.page.getByRole("dialog", { name: "Create superset" });
    await group
      .getByRole("button", { name: "Test press Chest · Arms" })
      .click();
    await group
      .getByLabel("Rest after")
      .selectOption({ label: "2. Test press" });
    await group.getByRole("button", { name: "Save superset" }).click();
    await first.page
      .getByRole("button", { name: "Finish Workout", exact: true })
      .click();
    const finish = first.page.getByRole("dialog", { name: "Finish workout?" });
    await finish
      .getByRole("checkbox", { name: /Save this workout as a new routine/ })
      .check();
    await finish
      .getByRole("button", { name: "Save routine and finish" })
      .click();
    await expect(finish.getByLabel("Routine name")).toBeFocused();
    await finish.getByLabel("Routine name").fill("Travel press");
    await first.page
      .getByRole("button", { name: "Save routine and finish", exact: true })
      .click();
    await expect(
      first.page.getByRole("button", { name: "Start routine “Travel press”" }),
    ).toBeVisible();
    await first.page.getByRole("button", { name: /^Sunday · Week 1,/ }).click();
    await first.page.getByRole("button", { name: "Edit day plan" }).click();
    await first.page
      .getByLabel("Planned workout")
      .selectOption({ label: "Travel press" });
    await first.page.getByRole("button", { name: "Save plan" }).click();
    await expect(
      first.page.getByRole("button", {
        name: /^Sunday · Week 1,.*Travel press$/,
      }),
    ).toHaveText("T");
    await first.ctx.setOffline(false);
    await expect
      .poll(async () => Object.keys((await read()).completed_sets).length)
      .toBe(2);
    const syncedOccurrences = Object.values((await read()).occurrences);
    const pair = syncedOccurrences
      .filter((row) => row.id !== o)
      .sort((a, b) => a.rank - b.rank);
    expect(pair).toHaveLength(2);
    expect(pair[0].superset_id).toBeTruthy();
    expect(pair[1].superset_id).toBe(pair[0].superset_id);
    expect(pair.map((row) => row.superset_rest)).toEqual([null, true]);
    // Delete the second session offline and check the entire persisted journal after reconnect.
    await first.ctx.setOffline(true);
    await nav.getByRole("button", { name: "Saved", exact: true }).click();
    const saved = first.page.locator(".saved-item");
    await saved
      .first()
      .getByRole("button", { name: /Options for/ })
      .click();
    await first.page.getByRole("menuitem", { name: "Delete workout" }).click();
    await first.page
      .getByRole("dialog", { name: "Delete workout?" })
      .getByRole("button", { name: "Delete workout", exact: true })
      .click();
    await expect(saved).toHaveCount(1);
    await first.page.reload();
    await expect(saved).toHaveCount(1);
    await first.ctx.setOffline(false);
    await expect
      .poll(async () => Object.keys((await read()).workouts).length)
      .toBe(1);
    const remaining = await read();
    expect(Object.keys(remaining.occurrences)).toEqual([o]);
    expect(Object.keys(remaining.completed_sets)).toEqual([set.id]);
    expect(Object.keys(remaining.intervals)).toEqual(
      Object.keys(local.data.intervals),
    );
    expect(remaining.exercises[e.id].subtitle).toBe("Neutral grip");
    expect(remaining.exercises[e.id].muscle_groups).toBe(5);
    expect(remaining.exercises[e.id].pt_weekdays).toBe(0);
    const [routine] = Object.values(remaining.routines);
    expect(routine.name).toBe("Travel press");
    expect(Object.values(remaining.schedule_days)).toMatchObject([
      { day: 14, routine_id: routine.id },
    ]);
    expect((await b.client.from("schedule_days").select("*")).data).toEqual([]);
    const template = Object.values(remaining.routine_entries).sort(
      (a, b) => a.rank - b.rank,
    );
    expect(template).toHaveLength(2);
    for (const entry of template) {
      expect(entry).toMatchObject({
        routine_id: routine.id,
        exercise_id: e.id,
        default_sets: null,
        superset_id: pair[0].superset_id,
      });
    }
    expect(template.map((entry) => entry.superset_rest)).toEqual([null, true]);

    // A phone can report online while its expired session is still refreshing.
    await saved.getByRole("button", { name: /Options for/ }).click();
    await first.page.getByRole("menuitem", { name: "Resume" }).click();
    await expect(first.page.locator(".logged")).toHaveCount(1);
    await first.page.getByRole("button", { name: "Add set" }).click();
    await first.page.getByLabel("Set 2 weight in lb").fill("72");
    const refreshUrl = "**/auth/v1/token?grant_type=refresh_token";
    let releaseRefresh!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseRefresh = resolve;
    });
    await first.page.route(refreshUrl, async (route) => {
      await gate;
      await route.continue();
    });
    try {
      await first.page.evaluate(() => {
        const key = "sb-127-auth-token";
        const session = JSON.parse(localStorage.getItem(key) ?? "null");
        session.expires_at = Math.floor(Date.now() / 1000) - 60;
        localStorage.setItem(key, JSON.stringify(session));
      });
      const refreshing = first.page.waitForRequest(refreshUrl);
      await first.page.reload();
      await refreshing;
      await expect(first.page.getByLabel("Set 2 weight in lb")).toHaveValue(
        "72",
      );
      await expect(first.page.locator(".logged")).toHaveCount(1);
      const reps = first.page.getByLabel("Set 2 reps");
      await reps.fill("7");
      await reps.press("Enter");
      await expect(first.page.locator(".logged")).toHaveCount(2);
    } finally {
      releaseRefresh();
    }
    await first.page.getByRole("button", { name: "Minimize exercise" }).click();
    await checkSynced(first.page);
    await expect
      .poll(async () => sets(await read(), o).map((r) => r.amount))
      .toEqual([8, 7]);

    await nav.getByRole("button", { name: "PT", exact: true }).click();
    await expect(
      first.page.getByText("1 set in Freestyle workout"),
    ).toBeVisible();
    await first.page.getByRole("button", { name: /^Test press/ }).click();
    await first.page.getByRole("button", { name: machines[1].name }).click();
    await expect(first.page.getByLabel("Set 1 weight in lb")).toHaveValue("");
    await first.page.getByLabel("Set 1 weight in lb").fill("40");
    await first.page.getByLabel("Set 1 reps").fill("15");
    await first.page.getByLabel("Complete set 1").click();
    await expect(first.page.getByText("1 set in PT")).toBeVisible();
    await expect
      .poll(async () => Object.keys((await read()).completed_sets).length)
      .toBe(3);
    await second.page.reload();
    await checkSynced(second.page);
    await second.page.getByRole("button", { name: "Exercises" }).click();
    await expect(
      second.page.getByRole("button", { name: /^Test press/ }),
    ).toContainText("Chest · Arms");
    await second.page.getByRole("button", { name: "PT", exact: true }).click();
    await expect(second.page.getByText("1 set in PT")).toBeVisible();
    await second.page.getByRole("button", { name: /^Test press/ }).click();
    await expect(
      second.page.getByRole("button", { name: machines[1].name }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(second.page.locator(".logged-machine")).toHaveText(
      machines[1].name,
    );
    await expect(
      second.page.locator(".logged .record-value").last(),
    ).toHaveText("15");

    // Both sources share an inherited superset. Customize a new standalone
    // entry on just one of the links while the device is offline.
    await first.ctx.setOffline(true);
    await nav.getByRole("button", { name: "Routines" }).click();
    await first.page.getByLabel("Manage Travel press").click();
    await first.page
      .getByRole("menuitem", { name: "Duplicate routine" })
      .click();
    await first.page.getByLabel("Manage Travel press (copy)").click();
    await first.page.getByRole("menuitem", { name: "Edit routine" }).click();
    await first.page.getByRole("button", { name: "Add exercise" }).click();
    await first.page.getByRole("button", { name: /^Test press/ }).click();
    await first.page.getByRole("button", { name: "Save routine" }).click();
    await first.page.getByRole("button", { name: "New routine" }).click();
    await first.page.getByRole("button", { name: "Combo routine" }).click();
    await first.page.getByLabel("Routine name").fill("Double press");
    await first.page
      .getByRole("button", { name: "Add Travel press", exact: true })
      .click();
    await first.page
      .getByRole("button", { name: "Add Travel press (copy)" })
      .click();
    await first.page.getByRole("button", { name: "Create superset" }).click();
    await group.getByRole("button", { name: /^Test press/ }).click();
    await group.getByLabel("Rest after").selectOption({ label: "Off" });
    await group.getByRole("button", { name: "Save superset" }).click();
    await first.page
      .getByRole("button", { name: "Save combo routine" })
      .click();
    await first.ctx.setOffline(false);
    await expect
      .poll(async () => Object.keys((await read()).routine_parts).length)
      .toBe(2);
    const synced = await read();
    const combo = Object.values(synced.routines).find((r) => r.is_combo);
    expect(combo?.name).toBe("Double press");
    expect(
      Object.values(synced.routine_entries).some(
        (e) => e.routine_id === combo?.id,
      ),
    ).toBe(false);
    expect((await b.client.from("routine_parts").select("*")).data).toEqual([]);
    const [custom] = Object.values(synced.combo_supersets);
    expect(custom).toMatchObject({
      partner_ids: [e.id],
      rest_index: null,
      source_index: 0,
    });
    expect((await b.client.from("combo_supersets").select("*")).data).toEqual(
      [],
    );
    const otherCombo = ids();
    const invalid = await b.client.rpc("write_journal", {
      expected_owner: b.session.user.id,
      expected_revision: 0,
      changes: {
        routines: { put: [{ id: otherCombo, name: "Other", is_combo: true }] },
        routine_parts: {
          put: [
            {
              id: ids(),
              combo_id: otherCombo,
              routine_id: routine.id,
              rank: 1,
            },
          ],
        },
      },
    });
    expect(invalid.error?.code).toBe("23503");
    await second.page.reload();
    await checkSynced(second.page);
    await second.page
      .getByRole("button", { name: "Workout", exact: true })
      .click();
    await second.page
      .getByRole("button", { name: "Start routine “Double press”" })
      .click();
    await second.page
      .getByRole("button", { name: "Minimize exercise" })
      .click();
    await expect(
      second.page.getByRole("article", { name: "Superset" }),
    ).toHaveCount(3);

    // Test the server independently of the app's own offline cascades.
    await first.ctx.setOffline(true);
    await second.ctx.setOffline(true);
    const snapshot = await a.client.rpc("read_journal");
    const revision = (snapshot.data as { revision: number }).revision;
    const write = (changes: Json) =>
      a.client.rpc("write_journal", {
        expected_owner: owner,
        expected_revision: revision,
        changes,
      });
    const otherExercise = newExercise("Other press");
    const invalidMachine = await write({
      exercises: { put: [otherExercise] },
      exercise_machines: {
        put: [
          {
            ...synced.exercise_machines[machines[0].id],
            exercise_id: otherExercise.id,
          },
        ],
      },
    });
    expect(invalidMachine.error?.message).toContain(
      "Machine belongs to another exercise",
    );
    for (const invalid of [
      { ...custom, partner_ids: [ids()] },
      { ...custom, entry_id: template[0].id },
    ]) {
      const reply = await write({ combo_supersets: { put: [invalid] } });
      expect(reply.error?.message).toContain("Invalid combo superset");
    }
    const removed = await write({
      routine_entries: { remove: [custom.entry_id] },
    });
    expect(removed.error).toBeNull();
    expect((await read()).combo_supersets).toEqual({});
  } finally {
    for (const ctx of contexts) await ctx.close();
    for (const id of users) await admin.auth.admin.deleteUser(id);
  }
});
