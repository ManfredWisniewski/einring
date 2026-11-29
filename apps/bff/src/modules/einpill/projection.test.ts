import { describe, expect, it } from "vitest";
import { cycleAutoPauseDay, dayNumber, projectInventory } from "./projection.js";

const rev = (
  effectiveDate: string,
  pillsPerPackage: number,
  usageMilli: number,
  intervalDays = 1,
) => ({
  effectiveDate,
  pillsPerPackage,
  usageMilli,
  intervalDays,
});
const pkg = (
  id: string,
  addedDate: string,
  createdAt = `${addedDate} 08:00:00`,
  remainingPills: number | null = null,
) => ({
  id,
  addedDate,
  createdAt,
  remainingPills,
});

describe("einpill projection", () => {
  it("projects constant usage in whole UTC calendar days", () => {
    const p = projectInventory(
      [rev("2026-01-01", 30, 1000)],
      [pkg("a", "2026-01-01")],
      "2026-01-02",
    );
    expect(p).toMatchObject({
      state: "active",
      currentPackageId: "a",
      currentStartedDate: "2026-01-01",
      currentRemainingPills: 29,
      sparePackages: 0,
      totalRemainingPills: 29,
      remainingDays: 29,
      runoutDate: "2026-01-31",
    });
  });

  it("uses a custom remaining amount as the package starting quantity", () => {
    const p = projectInventory(
      [rev("2026-01-01", 30, 1000)],
      [pkg("partial", "2026-01-01", "2026-01-01 08:00:00", 4)],
      "2026-01-02",
    );
    expect(p).toMatchObject({
      state: "active",
      currentPackageId: "partial",
      currentRemainingPills: 3,
      totalRemainingPills: 3,
      remainingDays: 3,
      runoutDate: "2026-01-05",
    });
  });

  it("uses exact decimal milli-pill arithmetic", () => {
    const p = projectInventory(
      [rev("2026-01-01", 7, 2000)],
      [pkg("a", "2026-01-01")],
      "2026-01-04",
    );
    expect(p.currentRemainingPills).toBe(1);
    expect(p.remainingDays).toBe(1);
    expect(p.runoutDate).toBe("2026-01-05");
  });

  it("divides daily usage by the interval", () => {
    const p = projectInventory(
      [rev("2026-01-01", 10, 1000, 2)],
      [pkg("a", "2026-01-01")],
      "2026-01-02",
    );
    expect(p).toMatchObject({
      currentRemainingPills: 9.5,
      totalRemainingPills: 9.5,
      remainingDays: 19,
      runoutDate: "2026-01-21",
    });
  });

  it("does not round repeating interval rates before calculating runout", () => {
    const p = projectInventory(
      [rev("2026-01-01", 1, 1000, 3)],
      [pkg("a", "2026-01-01")],
      "2026-01-02",
    );
    expect(p.currentRemainingPills).toBe(0.667);
    expect(p.remainingDays).toBe(2);
    expect(p.runoutDate).toBe("2026-01-04");
  });

  it("applies interval revisions piecewise by consumption date", () => {
    const p = projectInventory(
      [rev("2026-01-01", 5, 1000, 1), rev("2026-01-04", 5, 1000, 2)],
      [pkg("a", "2026-01-01")],
      "2026-01-04",
    );
    expect(p.currentRemainingPills).toBe(2);
    expect(p.runoutDate).toBe("2026-01-08");
  });

  it("keeps deterministic same-date order and counts unopened spares", () => {
    const p = projectInventory(
      [rev("2026-01-01", 2, 1000)],
      [
        pkg("first", "2026-01-01", "2026-01-01 08:00:00"),
        pkg("spare", "2026-01-01", "2026-01-01 08:01:00"),
      ],
      "2026-01-02",
    );
    // The first two-pill package is current; the later two-pill package is still unopened.
    expect(p.currentPackageId).toBe("first");
    expect(p.currentRemainingPills).toBe(1);
    expect(p.sparePackages).toBe(1);
    expect(p.totalRemainingPills).toBe(3);
    expect(p.runoutDate).toBe("2026-01-05");
  });

  it("starts a later package on its addition date after a stock gap", () => {
    const p = projectInventory(
      [rev("2026-01-01", 2, 1000)],
      [pkg("a", "2026-01-01"), pkg("b", "2026-01-10")],
      "2026-01-11",
    );
    expect(p.currentPackageId).toBe("b");
    expect(p.currentStartedDate).toBe("2026-01-10");
    expect(p.currentRemainingPills).toBe(1);
    expect(p.runoutDate).toBe("2026-01-12");
  });

  it("applies usage revisions piecewise by consumption date", () => {
    const p = projectInventory(
      [rev("2026-01-01", 10, 1000), rev("2026-01-03", 10, 2000)],
      [pkg("a", "2026-01-01")],
      "2026-01-04",
    );
    expect(p.currentRemainingPills).toBe(6);
    expect(p.runoutDate).toBe("2026-01-07");
  });

  it("applies package-format revisions by package addition date", () => {
    const p = projectInventory(
      [rev("2026-01-01", 10, 1000), rev("2026-01-05", 20, 1000)],
      [pkg("old", "2026-01-04"), pkg("new", "2026-01-06")],
      "2026-01-04",
    );
    expect(p.totalRemainingPills).toBe(30);
    expect(p.runoutDate).toBe("2026-02-03");
  });

  it("includes future usage revisions in the projected runout", () => {
    const p = projectInventory(
      [rev("2026-01-01", 30, 1000), rev("2026-01-10", 30, 2000)],
      [pkg("a", "2026-01-01")],
      "2026-01-01",
    );
    expect(p.runoutDate).toBe("2026-01-21");
    expect(p.remainingDays).toBe(20);
  });

  it("distinguishes untracked and exhausted stock", () => {
    const untracked = projectInventory([rev("2026-01-01", 30, 1000)], [], "2026-01-01");
    expect(untracked).toMatchObject({ state: "untracked", runoutDate: null, remainingDays: 0 });
    const exhausted = projectInventory(
      [rev("2026-01-01", 1, 1000)],
      [pkg("a", "2026-01-01")],
      "2026-01-02",
    );
    expect(exhausted).toMatchObject({
      state: "exhausted",
      runoutDate: "2026-01-02",
      remainingDays: 0,
      totalRemainingPills: 0,
    });
  });

  it("consumes nothing during a closed pause", () => {
    const p = projectInventory(
      [rev("2026-01-01", 10, 1000)],
      [
        {
          ...pkg("a", "2026-01-01"),
          pauses: [{ startDate: "2026-01-03", endDate: "2026-01-06" }],
        },
      ],
      "2026-01-07",
    );
    // Days 1-2 and 6 consumed; days 3-5 were paused.
    expect(p).toMatchObject({
      state: "active",
      currentPackageId: "a",
      currentRemainingPills: 7,
      runoutDate: "2026-01-14",
      remainingDays: 7,
    });
  });

  it("supports repeated pause periods on one package", () => {
    const p = projectInventory(
      [rev("2026-01-01", 10, 1000)],
      [
        {
          ...pkg("a", "2026-01-01"),
          pauses: [
            { startDate: "2026-01-03", endDate: "2026-01-05" },
            { startDate: "2026-01-08", endDate: "2026-01-10" },
          ],
        },
      ],
      "2026-01-11",
    );
    // 10 calendar days elapsed, 4 of them paused → 6 pills consumed.
    expect(p.currentRemainingPills).toBe(4);
    expect(p.runoutDate).toBe("2026-01-15");
  });

  it("reports an open pause as paused without a finite runout", () => {
    const p = projectInventory(
      [rev("2026-01-01", 30, 1000)],
      [
        {
          ...pkg("a", "2026-01-01"),
          pauses: [{ startDate: "2026-01-10", endDate: null }],
        },
        pkg("spare", "2026-01-02", "2026-01-02 08:00:00"),
      ],
      "2026-01-10",
    );
    expect(p).toMatchObject({
      state: "paused",
      currentPackageId: "a",
      currentRemainingPills: 21,
      sparePackages: 1,
      totalRemainingPills: 51,
      remainingDays: null,
      runoutDate: null,
    });
  });

  it("keeps consuming until the pause start day", () => {
    const p = projectInventory(
      [rev("2026-01-01", 10, 1000)],
      [
        {
          ...pkg("a", "2026-01-01"),
          pauses: [{ startDate: "2026-01-05", endDate: "2026-01-06" }],
        },
      ],
      "2026-01-06",
    );
    // Days 1-4 consumed; day 5 was paused.
    expect(p.currentRemainingPills).toBe(6);
    expect(p.runoutDate).toBe("2026-01-12");
  });

  it("counts unpaused days for the cycle auto-pause day", () => {
    // 14 unpaused days from the anchor pause on the 15th day.
    expect(cycleAutoPauseDay(dayNumber("2026-01-01"), 14)).toBe(dayNumber("2026-01-15"));
    // A closed pause inside the budget shifts the auto-pause day by its length.
    expect(
      cycleAutoPauseDay(dayNumber("2026-01-01"), 5, [
        { startDate: "2026-01-03", endDate: "2026-01-06" },
      ]),
    ).toBe(dayNumber("2026-01-09"));
    // An open pause makes the countdown indefinite.
    expect(
      cycleAutoPauseDay(dayNumber("2026-01-01"), 5, [{ startDate: "2026-01-03", endDate: null }]),
    ).toBe(Number.POSITIVE_INFINITY);
  });
});
