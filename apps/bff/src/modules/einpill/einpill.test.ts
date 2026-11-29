import { describe, expect, it } from "vitest";
import { loadConfig } from "../../config.js";
import { TEST_USER, testApp, testEnv } from "../../test-utils.js";

type TApp = Awaited<ReturnType<typeof testApp>>;

const jsonHeaders = (auth: TApp["auth"]) => ({ ...auth, "content-type": "application/json" });
const post = (app: TApp["app"], url: string, auth: TApp["auth"], payload?: object) =>
  app.inject({ method: "POST", url, headers: jsonHeaders(auth), payload });
const put = (app: TApp["app"], url: string, auth: TApp["auth"], payload?: object) =>
  app.inject({ method: "PUT", url, headers: jsonHeaders(auth), payload });
const patch = (app: TApp["app"], url: string, auth: TApp["auth"], payload?: object) =>
  app.inject({ method: "PATCH", url, headers: jsonHeaders(auth), payload });
const del = (app: TApp["app"], url: string, auth: TApp["auth"]) =>
  app.inject({ method: "DELETE", url, headers: auth });
const get = (app: TApp["app"], url: string, auth: TApp["auth"]) =>
  app.inject({ method: "GET", url, headers: auth });

const day = (offset: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};

async function createMedication(
  app: TApp["app"],
  auth: TApp["auth"],
  input: Record<string, unknown> = {},
) {
  const res = await post(app, "/api/einpill/medications", auth, {
    name: "Testpill",
    pillsPerPackage: 10,
    dailyUsage: 1,
    ...input,
  });
  expect(res.statusCode).toBe(201);
  return res.json().medication;
}

describe("einpill module (spec einpill)", () => {
  it("creates, validates, edits, archives, reactivates and deletes medications (SC-001)", async () => {
    const { app, auth } = await testApp();
    expect((await post(app, "/api/einpill/medications", auth, { name: "" })).statusCode).toBe(400);
    expect(
      (
        await post(app, "/api/einpill/medications", auth, {
          name: "Bad",
          pillsPerPackage: 0,
          dailyUsage: 1,
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await post(app, "/api/einpill/medications", auth, {
          name: "Bad",
          pillsPerPackage: 10,
          dailyUsage: 1.0001,
        })
      ).statusCode,
    ).toBe(400);
    for (const input of [
      { name: "x".repeat(121), pillsPerPackage: 10, dailyUsage: 1 },
      { name: "Bad", pillsPerPackage: -1, dailyUsage: 1 },
      { name: "Bad", pillsPerPackage: 10_001, dailyUsage: 1 },
      { name: "Bad", pillsPerPackage: 1.5, dailyUsage: 1 },
      { name: "Bad", pillsPerPackage: "10", dailyUsage: 1 },
      { name: "Bad", pillsPerPackage: 10, dailyUsage: -1 },
      { name: "Bad", pillsPerPackage: 10, dailyUsage: 101 },
      { name: "Bad", pillsPerPackage: 10, dailyUsage: "1" },
      { name: "Bad", pillsPerPackage: 10, dailyUsage: 1, intervalDays: 0 },
      { name: "Bad", pillsPerPackage: 10, dailyUsage: 1, intervalDays: 1.5 },
      { name: "Bad", pillsPerPackage: 10, dailyUsage: 1, intervalDays: 10_001 },
      { name: "Bad", pillsPerPackage: 10, dailyUsage: 1, intervalDays: "2" },
    ]) {
      expect((await post(app, "/api/einpill/medications", auth, input)).statusCode).toBe(400);
    }

    const med = await createMedication(app, auth, { name: "  Ringoxid  " });
    expect(med.name).toBe("Ringoxid");
    expect(med.archived).toBe(false);
    expect(med.revisions).toHaveLength(1);
    expect(med.intervalDays).toBe(1);
    expect(med.revisions[0].intervalDays).toBe(1);
    expect(med.projection.state).toBe("untracked");

    const renamed = await patch(app, `/api/einpill/medications/${med.id}`, auth, {
      name: "Ringoxid forte",
    });
    expect(renamed.statusCode).toBe(200);
    expect(renamed.json().medication.name).toBe("Ringoxid forte");

    const archived = await patch(app, `/api/einpill/medications/${med.id}`, auth, {
      archived: true,
    });
    expect(archived.json().medication.archived).toBe(true);
    expect((await get(app, "/api/einpill/medications", auth)).json().medications).toHaveLength(0);
    expect(
      (await get(app, "/api/einpill/medications?includeArchived=1", auth)).json().medications,
    ).toHaveLength(1);

    await patch(app, `/api/einpill/medications/${med.id}`, auth, { archived: false });
    expect((await get(app, "/api/einpill/medications", auth)).json().medications).toHaveLength(1);
    expect((await del(app, `/api/einpill/medications/${med.id}`, auth)).statusCode).toBe(204);
    expect((await get(app, "/api/einpill/medications", auth)).json().medications).toHaveLength(0);
  });

  it("scopes every medication and package route to the caller (SC-001, NFR-001)", async () => {
    const { app, auth } = await testApp({
      verifyToken: async (token) => (token === "other-token" ? { sub: "other-user" } : TEST_USER),
    });
    const other = { authorization: "Bearer other-token" };
    const med = await createMedication(app, auth);
    const pkg = await post(app, `/api/einpill/medications/${med.id}/packages`, auth, {
      addedDate: day(0),
    });
    const pkgId = pkg.json().medication.packages[0].id;

    expect(
      (await patch(app, `/api/einpill/medications/${med.id}`, other, { name: "x" })).statusCode,
    ).toBe(404);
    expect((await del(app, `/api/einpill/medications/${med.id}`, other)).statusCode).toBe(404);
    expect(
      (await patch(app, `/api/einpill/packages/${pkgId}`, other, { addedDate: day(0) })).statusCode,
    ).toBe(404);
    expect((await del(app, `/api/einpill/packages/${pkgId}`, other)).statusCode).toBe(404);
    expect((await get(app, "/api/einpill/medications", other)).json().medications).toHaveLength(0);
    expect((await get(app, "/api/einpill/medications", { authorization: "" })).statusCode).toBe(
      401,
    );
  });

  it("upserts same-date revisions and accepts past, current and future effective dates (SC-002)", async () => {
    const { app, auth } = await testApp();
    const med = await createMedication(app, auth, { effectiveDate: day(0), dailyUsage: 1 });
    const overwritten = await put(app, `/api/einpill/medications/${med.id}/revision`, auth, {
      effectiveDate: day(0),
      pillsPerPackage: 20,
      dailyUsage: 0.5,
      intervalDays: 2,
    });
    expect(overwritten.statusCode).toBe(200);
    expect(overwritten.json().medication.revisions).toHaveLength(1);
    expect(overwritten.json().medication.pillsPerPackage).toBe(20);
    expect(overwritten.json().medication.dailyUsage).toBe(0.5);
    expect(overwritten.json().medication.intervalDays).toBe(2);
    expect(overwritten.json().medication.revisions[0].intervalDays).toBe(2);

    for (const effectiveDate of [day(-10), day(10)]) {
      const res = await put(app, `/api/einpill/medications/${med.id}/revision`, auth, {
        effectiveDate,
        pillsPerPackage: 30,
        dailyUsage: 1.5,
      });
      expect(res.statusCode).toBe(200);
    }
    const listed = (await get(app, "/api/einpill/medications", auth)).json().medications[0];
    expect(listed.revisions).toHaveLength(3);
    expect(listed.revisions.map((r: { effectiveDate: string }) => r.effectiveDate)).toEqual([
      day(-10),
      day(0),
      day(10),
    ]);
  });

  it("adds, edits and deletes packages and returns the server projection (SC-002)", async () => {
    const { app, auth } = await testApp();
    const med = await createMedication(app, auth, {
      pillsPerPackage: 10,
      dailyUsage: 1,
      effectiveDate: day(-1),
    });
    expect(
      (await post(app, `/api/einpill/medications/${med.id}/packages`, auth, { addedDate: day(1) }))
        .statusCode,
    ).toBe(400);

    const added = await post(app, `/api/einpill/medications/${med.id}/packages`, auth, {
      addedDate: day(0),
    });
    expect(added.statusCode).toBe(201);
    const withPackage = added.json().medication;
    expect(withPackage.projection).toMatchObject({
      state: "active",
      currentRemainingPills: 10,
      totalRemainingPills: 10,
      remainingDays: 10,
      runoutDate: day(10),
    });

    const pkgId = withPackage.packages[0].id;
    const edited = await patch(app, `/api/einpill/packages/${pkgId}`, auth, { addedDate: day(-1) });
    expect(edited.statusCode).toBe(200);
    expect(edited.json().medication.projection.currentRemainingPills).toBe(9);
    expect((await del(app, `/api/einpill/packages/${pkgId}`, auth)).statusCode).toBe(204);
    const empty = (await get(app, "/api/einpill/medications", auth)).json().medications[0];
    expect(empty.projection.state).toBe("untracked");
  });

  it("uses the revisioned interval as a divisor in the server projection (SC-002)", async () => {
    const { app, auth } = await testApp();
    const med = await createMedication(app, auth, {
      pillsPerPackage: 10,
      dailyUsage: 1,
      intervalDays: 2,
      effectiveDate: day(0),
    });
    expect(med.intervalDays).toBe(2);

    const added = await post(app, `/api/einpill/medications/${med.id}/packages`, auth, {
      addedDate: day(0),
    });
    expect(added.statusCode).toBe(201);
    expect(added.json().medication.projection).toMatchObject({
      currentRemainingPills: 10,
      totalRemainingPills: 10,
      remainingDays: 20,
      runoutDate: day(20),
    });
  });

  it("accepts and edits whole-pill remaining amounts for started packages (SC-002)", async () => {
    const { app, auth } = await testApp();
    const med = await createMedication(app, auth, {
      pillsPerPackage: 10,
      dailyUsage: 1,
      effectiveDate: day(-1),
    });
    const url = `/api/einpill/medications/${med.id}/packages`;
    for (const remainingPills of [0, -1, 1.5, 11, "4"]) {
      expect((await post(app, url, auth, { addedDate: day(0), remainingPills })).statusCode).toBe(
        400,
      );
    }

    const added = await post(app, url, auth, { addedDate: day(0), remainingPills: 4 });
    expect(added.statusCode).toBe(201);
    expect(added.json().medication.packages[0].remainingPills).toBe(4);
    expect(added.json().medication.projection).toMatchObject({
      currentRemainingPills: 4,
      totalRemainingPills: 4,
      remainingDays: 4,
      runoutDate: day(4),
    });

    const pkgId = added.json().medication.packages[0].id;
    expect((await patch(app, `/api/einpill/packages/${pkgId}`, auth, {})).statusCode).toBe(400);
    expect(
      (await patch(app, `/api/einpill/packages/${pkgId}`, auth, { remainingPills: 11 })).statusCode,
    ).toBe(400);
    const edited = await patch(app, `/api/einpill/packages/${pkgId}`, auth, { remainingPills: 3 });
    expect(edited.statusCode).toBe(200);
    expect(edited.json().medication.packages[0]).toMatchObject({
      addedDate: day(0),
      remainingPills: 3,
    });
    expect(edited.json().medication.projection.currentRemainingPills).toBe(3);

    const cleared = await patch(app, `/api/einpill/packages/${pkgId}`, auth, {
      remainingPills: null,
    });
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json().medication.packages[0].remainingPills).toBeNull();
    expect(cleared.json().medication.projection.currentRemainingPills).toBe(10);
  });

  it("bounds a remaining amount by the package format effective on the addition date (SC-002)", async () => {
    const { app, auth } = await testApp();
    const med = await createMedication(app, auth, {
      pillsPerPackage: 10,
      dailyUsage: 1,
      effectiveDate: day(-1),
    });
    const revised = await put(app, `/api/einpill/medications/${med.id}/revision`, auth, {
      effectiveDate: day(-2),
      pillsPerPackage: 5,
      dailyUsage: 1,
    });
    expect(revised.statusCode).toBe(200);
    const url = `/api/einpill/medications/${med.id}/packages`;
    expect((await post(app, url, auth, { addedDate: day(-2), remainingPills: 6 })).statusCode).toBe(
      400,
    );
    expect((await post(app, url, auth, { addedDate: day(-2), remainingPills: 5 })).statusCode).toBe(
      201,
    );
  });

  it("contributes threshold warnings to einhub with structured i18n and dedupe (SC-004, SC-007)", async () => {
    const { app, auth } = await testApp({
      config: loadConfig({ ...testEnv(), MODULE_EINHUB_REFRESH_SECONDS: "0" }),
    });
    const med = await createMedication(app, auth, {
      pillsPerPackage: 10,
      dailyUsage: 1,
      effectiveDate: day(0),
    });
    await post(app, `/api/einpill/medications/${med.id}/packages`, auth, { addedDate: day(0) });

    const first = await get(app, "/api/einhub/notifications", auth);
    expect(first.statusCode).toBe(200);
    const items = first
      .json()
      .notifications.filter((n: { module: string }) => n.module === "einpill");
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      title: "Testpill runs out soon",
      read: false,
      i18n: {
        titleKey: "modules.einpill.notificationRestockTitle",
        bodyKey: "modules.einpill.notificationRestockBody",
      },
    });
    expect(first.json().unread).toBeGreaterThanOrEqual(1);

    const second = await get(app, "/api/einhub/notifications", auth);
    expect(
      second.json().notifications.filter((n: { module: string }) => n.module === "einpill"),
    ).toHaveLength(1);
  });

  it("does not warn above the threshold, before the first package or for archived meds; exhausted stock warns (SC-004)", async () => {
    const { app, auth } = await testApp({
      config: loadConfig({ ...testEnv(), MODULE_EINHUB_REFRESH_SECONDS: "0" }),
    });
    const quiet = await createMedication(app, auth, {
      name: "Quiet",
      pillsPerPackage: 20,
      dailyUsage: 1,
    });
    await post(app, `/api/einpill/medications/${quiet.id}/packages`, auth, { addedDate: day(0) });
    const threshold = await createMedication(app, auth, {
      name: "Threshold",
      pillsPerPackage: 14,
      dailyUsage: 1,
    });
    await post(app, `/api/einpill/medications/${threshold.id}/packages`, auth, {
      addedDate: day(0),
    });
    const aboveThreshold = await createMedication(app, auth, {
      name: "AboveThreshold",
      pillsPerPackage: 15,
      dailyUsage: 1,
    });
    await post(app, `/api/einpill/medications/${aboveThreshold.id}/packages`, auth, {
      addedDate: day(0),
    });
    const untracked = await createMedication(app, auth, { name: "Untracked" });
    expect(untracked.projection.state).toBe("untracked");
    const archived = await createMedication(app, auth, { name: "Archived", pillsPerPackage: 1 });
    await post(app, `/api/einpill/medications/${archived.id}/packages`, auth, {
      addedDate: day(0),
    });
    await patch(app, `/api/einpill/medications/${archived.id}`, auth, { archived: true });

    let feed = await get(app, "/api/einhub/notifications", auth);
    expect(
      feed.json().notifications.filter((n: { module: string }) => n.module === "einpill"),
    ).toHaveLength(1);
    expect(
      feed
        .json()
        .notifications.find((n: { module: string; title: string }) => n.module === "einpill").title,
    ).toBe("Threshold runs out soon");

    const exhausted = await createMedication(app, auth, {
      name: "Exhausted",
      pillsPerPackage: 1,
      dailyUsage: 1,
    });
    await post(app, `/api/einpill/medications/${exhausted.id}/packages`, auth, {
      addedDate: day(-3),
    });
    feed = await get(app, "/api/einhub/notifications", auth);
    const items = feed
      .json()
      .notifications.filter((n: { module: string }) => n.module === "einpill");
    expect(items).toHaveLength(2);
    expect(items[0].title).toBe("Exhausted is out of stock");
    expect(items[0].i18n.titleKey).toBe("modules.einpill.notificationOutTitle");
    expect(items[0].i18n.bodyKey).toBe("modules.einpill.notificationOutBody");
  });

  it("pauses and resumes only the current package and reports paused without runout (SC-008)", async () => {
    const { app, auth } = await testApp({
      config: loadConfig({ ...testEnv(), MODULE_EINHUB_REFRESH_SECONDS: "0" }),
    });
    const med = await createMedication(app, auth, {
      pillsPerPackage: 10,
      dailyUsage: 1,
      effectiveDate: day(0),
    });
    const url = `/api/einpill/medications/${med.id}/packages`;
    await post(app, url, auth, { addedDate: day(0) });
    const withSpare = await post(app, url, auth, { addedDate: day(0) });
    const packages = withSpare.json().medication.packages;
    const currentId = withSpare.json().medication.projection.currentPackageId;
    const spareId = packages.find((p: { id: string }) => p.id !== currentId).id;

    expect((await post(app, `/api/einpill/packages/${spareId}/pause`, auth, {})).statusCode).toBe(
      400,
    );
    expect((await post(app, "/api/einpill/packages/unknown/pause", auth, {})).statusCode).toBe(404);
    expect(
      (await post(app, `/api/einpill/packages/${currentId}/resume`, auth, {})).statusCode,
    ).toBe(400);

    const paused = await post(app, `/api/einpill/packages/${currentId}/pause`, auth, {});
    expect(paused.statusCode).toBe(201);
    const pausedMed = paused.json().medication;
    expect(pausedMed.projection).toMatchObject({
      state: "paused",
      currentPackageId: currentId,
      remainingDays: null,
      runoutDate: null,
    });
    const pause = pausedMed.packages.find((p: { id: string }) => p.id === currentId).pauses[0];
    expect(pause).toMatchObject({ startDate: day(0), endDate: null });

    expect((await post(app, `/api/einpill/packages/${currentId}/pause`, auth, {})).statusCode).toBe(
      400,
    );
    expect(
      (await get(app, "/api/einhub/notifications", auth))
        .json()
        .notifications.filter((n: { module: string }) => n.module === "einpill"),
    ).toHaveLength(0);

    const resumed = await post(app, `/api/einpill/packages/${currentId}/resume`, auth, {});
    expect(resumed.statusCode).toBe(200);
    const resumedMed = resumed.json().medication;
    expect(resumedMed.projection.state).toBe("active");
    expect(resumedMed.projection.runoutDate).toBe(day(20));
    expect(
      resumedMed.packages.find((p: { id: string }) => p.id === currentId).pauses[0].endDate,
    ).toBe(day(0));
  });

  it("auto-pauses the current package when its cycle days elapse and restarts on resume (SC-009)", async () => {
    const { app, auth } = await testApp();
    for (const cycleDays of [0, -1, 1.5, 10_001, "14"]) {
      expect(
        (
          await post(app, "/api/einpill/medications", auth, {
            name: "Bad",
            pillsPerPackage: 10,
            dailyUsage: 1,
            cycleDays,
          })
        ).statusCode,
      ).toBe(400);
    }

    const med = await createMedication(app, auth, {
      pillsPerPackage: 10,
      dailyUsage: 1,
      effectiveDate: day(-10),
      cycleDays: 2,
    });
    expect(med.cycleDays).toBe(2);

    // Package started three days ago: two unpaused days elapsed two days after the
    // start, so the auto-pause materializes with that past start date.
    const added = await post(app, `/api/einpill/medications/${med.id}/packages`, auth, {
      addedDate: day(-3),
    });
    expect(added.statusCode).toBe(201);
    const pausedMed = added.json().medication;
    const pkgId = pausedMed.projection.currentPackageId;
    expect(pausedMed.projection).toMatchObject({
      state: "paused",
      remainingDays: null,
      runoutDate: null,
    });
    expect(pausedMed.packages[0].pauses).toHaveLength(1);
    expect(pausedMed.packages[0].pauses[0]).toMatchObject({ startDate: day(-1), endDate: null });

    // Resuming closes the pause today and restarts the two-day cycle from today.
    const resumed = await post(app, `/api/einpill/packages/${pkgId}/resume`, auth, {});
    expect(resumed.statusCode).toBe(200);
    expect(resumed.json().medication.projection.state).toBe("active");
    expect(resumed.json().medication.projection.runoutDate).toBe(day(8));

    // Clearing the cycle keeps it from auto-pausing again.
    const cleared = await patch(app, `/api/einpill/medications/${med.id}`, auth, {
      cycleDays: null,
    });
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json().medication.cycleDays).toBeNull();
  });

  it("registers as a standard backend module with a semver version (SC-005)", async () => {
    const { app, auth } = await testApp();
    const modules = (await get(app, "/api/modules", auth)).json().modules;
    expect(modules.find((m: { id: string }) => m.id === "einpill")).toMatchObject({
      version: "0.6.0",
      requires: [],
    });
  });
  it("orders medications by runout urgency with unprojected rows last (SC-003)", async () => {
    const { app, auth } = await testApp();
    const late = await createMedication(app, auth, {
      name: "Late",
      pillsPerPackage: 20,
      dailyUsage: 1,
    });
    const early = await createMedication(app, auth, {
      name: "Early",
      pillsPerPackage: 2,
      dailyUsage: 1,
    });
    await createMedication(app, auth, { name: "Untracked" });
    await post(app, `/api/einpill/medications/${late.id}/packages`, auth, { addedDate: day(0) });
    await post(app, `/api/einpill/medications/${early.id}/packages`, auth, { addedDate: day(0) });

    const medications = (await get(app, "/api/einpill/medications", auth)).json().medications;
    expect(medications.map((m: { name: string }) => m.name)).toEqual([
      "Early",
      "Late",
      "Untracked",
    ]);
  });

  it("is controlled by standard MODULES enablement (SC-005)", async () => {
    const { app, auth } = await testApp({
      config: loadConfig({ ...testEnv(), MODULES: "einhub" }),
    });
    expect((await get(app, "/api/einpill/medications", auth)).statusCode).toBe(404);
    const modules = (await get(app, "/api/modules", auth)).json().modules;
    expect(modules.some((m: { id: string }) => m.id === "einpill")).toBe(false);
  });
});
