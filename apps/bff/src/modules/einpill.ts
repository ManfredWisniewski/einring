import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { AppContext } from "../app.js";
import type { EinpillMedicationRow, Store } from "../db.js";
import {
  cycleAutoPauseDay,
  dayDate,
  dayNumber,
  projectInventory,
  revisionForDate,
} from "./einpill/projection.js";
import type { BffModule } from "./types.js";

const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  });

const dosageFields = {
  pillsPerPackage: z.number().int().min(1).max(10_000),
  dailyUsage: z
    .number()
    .finite()
    .gt(0)
    .max(100)
    .refine((v) => Math.abs(v * 1000 - Math.round(v * 1000)) < 1e-7),
  intervalDays: z.number().int().min(1).max(10_000).default(1),
};

const cycleDaysSchema = z.number().int().min(1).max(10_000).nullable().optional();

const createSchema = z.object({
  name: z.string().trim().min(1).max(120),
  ...dosageFields,
  cycleDays: cycleDaysSchema,
  effectiveDate: dateSchema.optional(),
});

const patchSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    archived: z.boolean().optional(),
    cycleDays: cycleDaysSchema,
  })
  .refine((v) => v.name !== undefined || v.archived !== undefined || v.cycleDays !== undefined);

const revisionSchema = z.object({
  effectiveDate: dateSchema,
  ...dosageFields,
});

const remainingPillsSchema = z.number().int().min(1).max(10_000).nullable().optional();
const packageCreateSchema = z.object({
  addedDate: dateSchema,
  remainingPills: remainingPillsSchema,
});
const packagePatchSchema = z
  .object({
    addedDate: dateSchema.optional(),
    remainingPills: remainingPillsSchema,
  })
  .refine((v) => v.addedDate !== undefined || v.remainingPills !== undefined);

const todayUtc = () => new Date().toISOString().slice(0, 10);
const usageMilli = (dailyUsage: number) => Math.round(dailyUsage * 1000);

function validationError(reply: { code: (n: number) => { send: (body: unknown) => unknown } }) {
  return reply.code(400).send({ error: "invalid request" });
}

function remainingWithinPackageFormat(
  store: Store,
  sub: string,
  medicationId: string,
  addedDate: string,
  remainingPills: number | null | undefined,
) {
  if (remainingPills === null || remainingPills === undefined) return true;
  const revisions = store.listEinpillRevisions(sub, medicationId);
  if (revisions.length === 0) return false;
  return remainingPills <= revisionForDate(revisions, addedDate).pillsPerPackage;
}

function apiMedication(store: Store, med: EinpillMedicationRow, today: string) {
  const revisions = store.listEinpillRevisions(med.sub, med.id);
  const packages = store.listEinpillPackages(med.sub, med.id);
  const pausesByPackage = new Map<
    string,
    { id: string; startDate: string; endDate: string | null }[]
  >();
  for (const pause of store.listEinpillPackagePauses(med.sub, med.id)) {
    const list = pausesByPackage.get(pause.packageId) ?? [];
    list.push({ id: pause.id, startDate: pause.startDate, endDate: pause.endDate });
    pausesByPackage.set(pause.packageId, list);
  }
  const projectionInput = () => packages.map((p) => ({ ...p, pauses: pausesByPackage.get(p.id) }));
  let projection = projectInventory(revisions, projectionInput(), today);
  if (
    med.cycleDays !== null &&
    projection.state === "active" &&
    projection.currentPackageId !== null &&
    projection.currentStartedDate !== null
  ) {
    const pkgPauses = pausesByPackage.get(projection.currentPackageId) ?? [];
    const anchor = Math.max(
      dayNumber(projection.currentStartedDate),
      ...pkgPauses.filter((p) => p.endDate !== null).map((p) => dayNumber(p.endDate as string)),
    );
    const autoDay = cycleAutoPauseDay(anchor, med.cycleDays, pkgPauses);
    if (autoDay <= dayNumber(today)) {
      const pause = store.createEinpillPackagePause({
        id: randomUUID(),
        sub: med.sub,
        medicationId: med.id,
        packageId: projection.currentPackageId,
        startDate: dayDate(autoDay),
        endDate: null,
      });
      pkgPauses.push({ id: pause.id, startDate: pause.startDate, endDate: pause.endDate });
      pausesByPackage.set(projection.currentPackageId, pkgPauses);
      projection = projectInventory(revisions, projectionInput(), today);
    }
  }
  const current = revisionForDate(revisions, today);
  return {
    id: med.id,
    name: med.name,
    cycleDays: med.cycleDays,
    pillsPerPackage: current.pillsPerPackage,
    dailyUsage: current.usageMilli / 1000,
    intervalDays: current.intervalDays,
    archived: med.archived === 1,
    revisions: revisions.map((r) => ({
      effectiveDate: r.effectiveDate,
      pillsPerPackage: r.pillsPerPackage,
      dailyUsage: r.usageMilli / 1000,
      intervalDays: r.intervalDays,
    })),
    packages: packages.map((p) => ({
      id: p.id,
      addedDate: p.addedDate,
      remainingPills: p.remainingPills,
      pauses: pausesByPackage.get(p.id) ?? [],
    })),
    projection,
  };
}

function listMedications(store: Store, sub: string, includeArchived: boolean, today: string) {
  return store
    .listEinpillMedications(sub, includeArchived)
    .map((m) => apiMedication(store, m, today))
    .sort((a, b) => {
      if (a.projection.runoutDate === null && b.projection.runoutDate === null) {
        return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
      }
      if (a.projection.runoutDate === null) return 1;
      if (b.projection.runoutDate === null) return -1;
      return (
        a.projection.runoutDate.localeCompare(b.projection.runoutDate) ||
        a.name.localeCompare(b.name, undefined, { sensitivity: "base" })
      );
    });
}

function loadOwnMedication(ctx: AppContext, sub: string, id: string) {
  return ctx.store.getEinpillMedication(sub, id);
}

export const einpillModule: BffModule = {
  id: "einpill",
  version: "0.6.0",

  notifications(ctx) {
    return {
      async poll(sub) {
        const today = todayUtc();
        return listMedications(ctx.store, sub, false, today)
          .filter(
            (m) =>
              (m.projection.state === "active" || m.projection.state === "exhausted") &&
              m.projection.remainingDays !== null &&
              m.projection.remainingDays <= 14,
          )
          .map((m) => {
            const exhausted = m.projection.state === "exhausted";
            const runoutDate = m.projection.runoutDate ?? today;
            return {
              sourceId: `restock-${m.id}-${runoutDate}`,
              title: exhausted ? `${m.name} is out of stock` : `${m.name} runs out soon`,
              body: exhausted
                ? `Stock has been exhausted since ${runoutDate}.`
                : `Projected run-out date: ${runoutDate} (${m.projection.remainingDays} days remaining).`,
              at: new Date().toISOString(),
              i18n: {
                titleKey: exhausted
                  ? "modules.einpill.notificationOutTitle"
                  : "modules.einpill.notificationRestockTitle",
                titleParams: { name: m.name },
                bodyKey: exhausted
                  ? "modules.einpill.notificationOutBody"
                  : "modules.einpill.notificationRestockBody",
                bodyParams: { runoutDate, days: m.projection.remainingDays },
              },
            };
          });
      },
    };
  },

  register(api, ctx) {
    const store = ctx.store;

    api.get("/medications", async (req) => {
      const q = req.query as { includeArchived?: string };
      const includeArchived = q.includeArchived === "1" || q.includeArchived === "true";
      return { medications: listMedications(store, req.user.sub, includeArchived, todayUtc()) };
    });

    api.post("/medications", async (req, reply) => {
      const parsed = createSchema.safeParse(req.body ?? {});
      if (!parsed.success) return validationError(reply);
      const id = randomUUID();
      const today = todayUtc();
      const med = store.createEinpillMedication(
        {
          id,
          sub: req.user.sub,
          name: parsed.data.name,
          archived: 0,
          cycleDays: parsed.data.cycleDays ?? null,
        },
        {
          id: randomUUID(),
          sub: req.user.sub,
          medicationId: id,
          effectiveDate: parsed.data.effectiveDate ?? today,
          pillsPerPackage: parsed.data.pillsPerPackage,
          usageMilli: usageMilli(parsed.data.dailyUsage),
          intervalDays: parsed.data.intervalDays,
        },
      );
      return reply.code(201).send({ medication: apiMedication(store, med, today) });
    });

    api.patch("/medications/:id", async (req, reply) => {
      const parsed = patchSchema.safeParse(req.body ?? {});
      if (!parsed.success) return validationError(reply);
      const id = (req.params as { id: string }).id;
      const updated = store.updateEinpillMedication(req.user.sub, id, {
        ...(parsed.data.name !== undefined && { name: parsed.data.name }),
        ...(parsed.data.archived !== undefined && { archived: parsed.data.archived ? 1 : 0 }),
        ...(parsed.data.cycleDays !== undefined && { cycleDays: parsed.data.cycleDays }),
      });
      if (!updated) return reply.code(404).send({ error: "unknown medication" });
      return { medication: apiMedication(store, updated, todayUtc()) };
    });

    api.put("/medications/:id/revision", async (req, reply) => {
      const parsed = revisionSchema.safeParse(req.body ?? {});
      if (!parsed.success) return validationError(reply);
      const id = (req.params as { id: string }).id;
      const med = loadOwnMedication(ctx, req.user.sub, id);
      if (!med) return reply.code(404).send({ error: "unknown medication" });
      store.upsertEinpillRevision({
        id: randomUUID(),
        sub: req.user.sub,
        medicationId: id,
        effectiveDate: parsed.data.effectiveDate,
        pillsPerPackage: parsed.data.pillsPerPackage,
        usageMilli: usageMilli(parsed.data.dailyUsage),
        intervalDays: parsed.data.intervalDays,
      });
      return { medication: apiMedication(store, med, todayUtc()) };
    });

    api.delete("/medications/:id", async (req, reply) => {
      const id = (req.params as { id: string }).id;
      if (!store.deleteEinpillMedication(req.user.sub, id)) {
        return reply.code(404).send({ error: "unknown medication" });
      }
      return reply.code(204).send();
    });

    api.post("/medications/:id/packages", async (req, reply) => {
      const parsed = packageCreateSchema.safeParse(req.body ?? {});
      if (!parsed.success) return validationError(reply);
      const today = todayUtc();
      if (parsed.data.addedDate > today) return validationError(reply);
      const id = (req.params as { id: string }).id;
      const med = loadOwnMedication(ctx, req.user.sub, id);
      if (!med) return reply.code(404).send({ error: "unknown medication" });
      if (
        !remainingWithinPackageFormat(
          store,
          req.user.sub,
          id,
          parsed.data.addedDate,
          parsed.data.remainingPills,
        )
      ) {
        return validationError(reply);
      }
      store.createEinpillPackage({
        id: randomUUID(),
        sub: req.user.sub,
        medicationId: id,
        addedDate: parsed.data.addedDate,
        remainingPills: parsed.data.remainingPills ?? null,
      });
      return reply.code(201).send({ medication: apiMedication(store, med, today) });
    });

    api.patch("/packages/:id", async (req, reply) => {
      const parsed = packagePatchSchema.safeParse(req.body ?? {});
      if (!parsed.success) return validationError(reply);
      const today = todayUtc();
      const id = (req.params as { id: string }).id;
      const pkg = store.getEinpillPackage(req.user.sub, id);
      if (!pkg) return reply.code(404).send({ error: "unknown package" });
      const addedDate = parsed.data.addedDate ?? pkg.addedDate;
      if (addedDate > today) return validationError(reply);
      const remainingPills =
        parsed.data.remainingPills !== undefined ? parsed.data.remainingPills : pkg.remainingPills;
      if (
        !remainingWithinPackageFormat(
          store,
          req.user.sub,
          pkg.medicationId,
          addedDate,
          remainingPills,
        )
      ) {
        return validationError(reply);
      }
      const updated = store.updateEinpillPackage(req.user.sub, id, parsed.data);
      const med = updated ? loadOwnMedication(ctx, req.user.sub, updated.medicationId) : undefined;
      if (!updated || !med) return reply.code(404).send({ error: "unknown package" });
      return { medication: apiMedication(store, med, today) };
    });

    api.post("/packages/:id/pause", async (req, reply) => {
      const today = todayUtc();
      const id = (req.params as { id: string }).id;
      const pkg = store.getEinpillPackage(req.user.sub, id);
      if (!pkg) return reply.code(404).send({ error: "unknown package" });
      const med = loadOwnMedication(ctx, req.user.sub, pkg.medicationId);
      if (!med) return reply.code(404).send({ error: "unknown package" });
      const projection = apiMedication(store, med, today).projection;
      if (projection.currentPackageId !== id || projection.state !== "active") {
        return validationError(reply);
      }
      store.createEinpillPackagePause({
        id: randomUUID(),
        sub: req.user.sub,
        medicationId: pkg.medicationId,
        packageId: id,
        startDate: today,
        endDate: null,
      });
      return reply.code(201).send({ medication: apiMedication(store, med, today) });
    });

    api.post("/packages/:id/resume", async (req, reply) => {
      const today = todayUtc();
      const id = (req.params as { id: string }).id;
      const pkg = store.getEinpillPackage(req.user.sub, id);
      if (!pkg) return reply.code(404).send({ error: "unknown package" });
      const med = loadOwnMedication(ctx, req.user.sub, pkg.medicationId);
      if (!med) return reply.code(404).send({ error: "unknown package" });
      const open = store.getOpenEinpillPackagePause(req.user.sub, id);
      if (!open) return validationError(reply);
      store.closeEinpillPackagePause(req.user.sub, open.id, today);
      return { medication: apiMedication(store, med, today) };
    });

    api.delete("/packages/:id", async (req, reply) => {
      const id = (req.params as { id: string }).id;
      if (!store.deleteEinpillPackage(req.user.sub, id)) {
        return reply.code(404).send({ error: "unknown package" });
      }
      return reply.code(204).send();
    });
  },
};
