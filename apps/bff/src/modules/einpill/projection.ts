export interface EinpillRevisionInput {
  id?: string;
  effectiveDate: string;
  pillsPerPackage: number;
  usageMilli: number;
  intervalDays: number;
  createdAt?: string;
}

export interface EinpillPauseInput {
  startDate: string;
  /** Null while the pause is still open. */
  endDate: string | null;
}

export interface EinpillPackageInput {
  id: string;
  addedDate: string;
  remainingPills?: number | null;
  pauses?: EinpillPauseInput[];
  createdAt?: string;
}

export interface EinpillProjection {
  state: "untracked" | "active" | "paused" | "exhausted";
  currentPackageId: string | null;
  currentStartedDate: string | null;
  currentRemainingPills: number;
  sparePackages: number;
  totalRemainingPills: number;
  /** Null while the current package is paused; zero for exhausted stock. */
  remainingDays: number | null;
  runoutDate: string | null;
}

const DAY_MS = 86_400_000;

/** UTC calendar-date number; input is validated as YYYY-MM-DD by the caller. */
export function dayNumber(date: string): number {
  return Math.floor(Date.parse(`${date}T00:00:00Z`) / DAY_MS);
}

export function dayDate(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

function sortRevisions(revisions: EinpillRevisionInput[]) {
  return [...revisions].sort(
    (a, b) =>
      dayNumber(a.effectiveDate) - dayNumber(b.effectiveDate) ||
      (a.createdAt ?? "").localeCompare(b.createdAt ?? "") ||
      (a.id ?? "").localeCompare(b.id ?? ""),
  );
}

function sortPackages(packages: EinpillPackageInput[]) {
  return [...packages].sort(
    (a, b) =>
      dayNumber(a.addedDate) - dayNumber(b.addedDate) ||
      (a.createdAt ?? "").localeCompare(b.createdAt ?? "") ||
      a.id.localeCompare(b.id),
  );
}

interface NormalizedRevision extends EinpillRevisionInput {
  effectiveDay: number;
}

function normalizeRevisions(revisions: EinpillRevisionInput[]): NormalizedRevision[] {
  const sorted = sortRevisions(revisions);
  if (sorted.length === 0) throw new Error("einpill projection requires at least one revision");
  return sorted.map((r) => ({ ...r, effectiveDay: dayNumber(r.effectiveDate) }));
}

interface NormalizedPause {
  startDay: number;
  /** Exclusive resume day; Infinity while the pause is open. */
  endDay: number;
}

function normalizePauses(pauses: EinpillPauseInput[] | undefined): NormalizedPause[] {
  return (pauses ?? [])
    .map((p) => ({
      startDay: dayNumber(p.startDate),
      endDay: p.endDate === null ? Number.POSITIVE_INFINITY : dayNumber(p.endDate),
    }))
    .filter((p) => p.endDay > p.startDay)
    .sort((a, b) => a.startDay - b.startDay);
}

function pauseAt(pauses: NormalizedPause[], day: number): NormalizedPause | undefined {
  return pauses.find((p) => p.startDay <= day && day < p.endDay);
}

function nextPauseStart(pauses: NormalizedPause[], day: number, boundary: number): number {
  let next = boundary;
  for (const p of pauses) {
    if (p.startDay > day && p.startDay < next) next = p.startDay;
  }
  return next;
}

/**
 * Exact positive rational milli-pill arithmetic. Interval division often yields
 * repeating decimal rates (for example one pill every three days); rounding
 * those rates to milli-pills would move the projected run-out date.
 */
interface Rational {
  num: bigint;
  den: bigint;
}

function bigintGcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const next = x % y;
    x = y;
    y = next;
  }
  return x === 0n ? 1n : x;
}

function rational(num: bigint, den: bigint): Rational {
  if (den === 0n) throw new Error("einpill projection rational denominator is zero");
  if (num === 0n) return { num: 0n, den: 1n };
  const divisor = bigintGcd(num, den);
  return { num: num / divisor, den: den / divisor };
}

function rationalInteger(value: number): Rational {
  if (!Number.isSafeInteger(value)) throw new Error("einpill projection requires integer input");
  return { num: BigInt(value), den: 1n };
}

function addRational(a: Rational, b: Rational): Rational {
  return rational(a.num * b.den + b.num * a.den, a.den * b.den);
}

function subtractRational(a: Rational, b: Rational): Rational {
  return rational(a.num * b.den - b.num * a.den, a.den * b.den);
}

function multiplyRationalByInteger(a: Rational, value: number): Rational {
  if (!Number.isSafeInteger(value)) throw new Error("einpill projection requires integer days");
  return rational(a.num * BigInt(value), a.den);
}

function compareRational(a: Rational, b: Rational): number {
  const left = a.num * b.den;
  const right = b.num * a.den;
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function ceilDivPositive(num: bigint, den: bigint): bigint {
  return (num + den - 1n) / den;
}

/** Smallest whole number of days needed for `rate` to consume `remaining`. */
function ceilDaysNeeded(remaining: Rational, rate: Rational): bigint {
  if (rate.num <= 0n) throw new Error("einpill projection usage rate must be positive");
  return ceilDivPositive(remaining.num * rate.den, remaining.den * rate.num);
}

function rationalToNumber(value: Rational): number {
  return Number(value.num) / Number(value.den);
}

/** Round a positive milli-pill rational to the nearest whole milli-pill for API display. */
function rationalMilliToPills(value: Rational): number {
  const roundedMilli = (2n * value.num + value.den) / (2n * value.den);
  return Number(roundedMilli) / 1000;
}

function usageRateMilliPerDay(revision: EinpillRevisionInput): Rational {
  if (!Number.isSafeInteger(revision.usageMilli) || revision.usageMilli <= 0) {
    throw new Error("einpill projection usage must be a positive integer milli-value");
  }
  if (!Number.isSafeInteger(revision.intervalDays) || revision.intervalDays <= 0) {
    throw new Error("einpill projection interval must be a positive integer day count");
  }
  return rational(BigInt(revision.usageMilli), BigInt(revision.intervalDays));
}

/**
 * Latest revision effective on `day`; the earliest revision applies backward so
 * users can backdate packages before entering the medication into einring.
 */
function requiredAt<T>(rows: T[], index: number): T {
  const value = rows[index];
  if (value === undefined) throw new Error("einpill projection index out of range");
  return value;
}

function revisionIndexAt(revisions: NormalizedRevision[], day: number): number {
  let lo = 0;
  let hi = revisions.length - 1;
  let found = 0;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (requiredAt(revisions, mid).effectiveDay <= day) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

/** The revision effective on a UTC date string — used for the table's current values. */
export function revisionForDate(
  revisions: EinpillRevisionInput[],
  date: string,
): EinpillRevisionInput {
  const normalized = normalizeRevisions(revisions);
  return requiredAt(normalized, revisionIndexAt(normalized, dayNumber(date)));
}

function consumptionMilliRational(
  startDay: number,
  endDay: number,
  revisionInput: EinpillRevisionInput[],
  pauseInput?: EinpillPauseInput[],
): Rational {
  if (endDay <= startDay) return { num: 0n, den: 1n };
  const revisions = normalizeRevisions(revisionInput);
  const pauses = normalizePauses(pauseInput);
  let total: Rational = { num: 0n, den: 1n };
  let cursor = startDay;
  while (cursor < endDay) {
    const pause = pauseAt(pauses, cursor);
    if (pause) {
      cursor = Math.min(endDay, pause.endDay);
      continue;
    }
    const index = revisionIndexAt(revisions, cursor);
    const revision = requiredAt(revisions, index);
    const nextBoundary = nextPauseStart(
      pauses,
      cursor,
      index + 1 < revisions.length ? requiredAt(revisions, index + 1).effectiveDay : endDay,
    );
    const segmentEnd = Math.min(endDay, nextBoundary);
    if (segmentEnd <= cursor) {
      // Defensive guard against malformed duplicate boundaries; persisted input cannot produce one.
      cursor += 1;
      continue;
    }
    total = addRational(
      total,
      multiplyRationalByInteger(usageRateMilliPerDay(revision), segmentEnd - cursor),
    );
    cursor = segmentEnd;
  }
  return total;
}

/** Milli-pills consumed on the complete, unpaused calendar days in `[startDay, endDay)`. */
export function consumptionMilli(
  startDay: number,
  endDay: number,
  revisionInput: EinpillRevisionInput[],
  pauseInput?: EinpillPauseInput[],
): number {
  return rationalToNumber(consumptionMilliRational(startDay, endDay, revisionInput, pauseInput));
}

/**
 * First UTC calendar day on which `quantityMilli` is fully consumed, walking
 * revision and pause segments. Returns Infinity while an open pause makes
 * exhaustion indefinite.
 */
export function exhaustionAfter(
  startDay: number,
  quantityMilli: number,
  revisionInput: EinpillRevisionInput[],
  pauseInput?: EinpillPauseInput[],
): number {
  const revisions = normalizeRevisions(revisionInput);
  const pauses = normalizePauses(pauseInput);
  let cursor = startDay;
  let remaining = rationalInteger(quantityMilli);
  while (compareRational(remaining, { num: 0n, den: 1n }) > 0) {
    const pause = pauseAt(pauses, cursor);
    if (pause) {
      if (!Number.isFinite(pause.endDay)) return Number.POSITIVE_INFINITY;
      cursor = pause.endDay;
      continue;
    }
    const index = revisionIndexAt(revisions, cursor);
    const revision = requiredAt(revisions, index);
    const rate = usageRateMilliPerDay(revision);
    const daysNeeded = ceilDaysNeeded(remaining, rate);
    const boundary = nextPauseStart(
      pauses,
      cursor,
      index + 1 < revisions.length
        ? requiredAt(revisions, index + 1).effectiveDay
        : Number.POSITIVE_INFINITY,
    );
    if (!Number.isFinite(boundary) || daysNeeded <= BigInt(boundary - cursor)) {
      return cursor + Number(daysNeeded);
    }
    remaining = subtractRational(remaining, multiplyRationalByInteger(rate, boundary - cursor));
    cursor = boundary;
  }
  return cursor;
}

/**
 * UTC day number on which the `cycleDays`-th unpaused day starting at
 * `anchorDay` completes — the day a medication cycle auto-pauses. Returns
 * Infinity if an open pause interrupts the countdown.
 */
export function cycleAutoPauseDay(
  anchorDay: number,
  cycleDays: number,
  pauseInput?: EinpillPauseInput[],
): number {
  if (!Number.isSafeInteger(cycleDays) || cycleDays <= 0) {
    throw new Error("einpill projection cycle length must be a positive integer day count");
  }
  const pauses = normalizePauses(pauseInput);
  let cursor = anchorDay;
  let remaining = cycleDays;
  while (remaining > 0) {
    const pause = pauseAt(pauses, cursor);
    if (pause) {
      if (!Number.isFinite(pause.endDay)) return Number.POSITIVE_INFINITY;
      cursor = pause.endDay;
      continue;
    }
    const boundary = nextPauseStart(pauses, cursor, Number.POSITIVE_INFINITY);
    if (!Number.isFinite(boundary) || remaining <= boundary - cursor) {
      return cursor + remaining;
    }
    remaining -= boundary - cursor;
    cursor = boundary;
  }
  return cursor;
}

/**
 * Perfect-usage stock projection. Dates are UTC calendar dates; evaluation on
 * `today` consumes only complete days before today. Package format is read at
 * each package's addition date, while usage is piecewise by consumption date.
 */
export function projectInventory(
  revisionInput: EinpillRevisionInput[],
  packageInput: EinpillPackageInput[],
  today: string,
): EinpillProjection {
  const revisions = normalizeRevisions(revisionInput);
  const packages = sortPackages(packageInput);
  const todayDay = dayNumber(today);
  if (packages.length === 0) {
    return {
      state: "untracked",
      currentPackageId: null,
      currentStartedDate: null,
      currentRemainingPills: 0,
      sparePackages: 0,
      totalRemainingPills: 0,
      remainingDays: 0,
      runoutDate: null,
    };
  }

  interface PackageState {
    pkg: EinpillPackageInput;
    quantityMilli: number;
    startDay: number;
    endDay: number;
  }

  const states: PackageState[] = [];
  let previousEnd: number | null = null;
  for (const pkg of packages) {
    const addedDay = dayNumber(pkg.addedDate);
    const revision = requiredAt(revisions, revisionIndexAt(revisions, addedDay));
    const quantityMilli = (pkg.remainingPills ?? revision.pillsPerPackage) * 1000;
    const startDay = previousEnd === null ? addedDay : Math.max(addedDay, previousEnd);
    const endDay = exhaustionAfter(startDay, quantityMilli, revisions, pkg.pauses);
    states.push({ pkg, quantityMilli, startDay, endDay });
    previousEnd = endDay;
  }

  const currentIndex = states.findIndex((s) => s.endDay > todayDay);
  const finalRunoutDay = requiredAt(states, states.length - 1).endDay;
  if (currentIndex === -1) {
    return {
      state: "exhausted",
      currentPackageId: null,
      currentStartedDate: null,
      currentRemainingPills: 0,
      sparePackages: 0,
      totalRemainingPills: 0,
      remainingDays: 0,
      runoutDate: dayDate(finalRunoutDay),
    };
  }

  const current = requiredAt(states, currentIndex);
  const currentRemainingMilli = subtractRational(
    rationalInteger(current.quantityMilli),
    consumptionMilliRational(current.startDay, todayDay, revisions, current.pkg.pauses),
  );
  const spareMilli = states.slice(currentIndex + 1).reduce((sum, s) => sum + s.quantityMilli, 0);
  const totalRemainingMilli = addRational(currentRemainingMilli, rationalInteger(spareMilli));
  const paused = normalizePauses(current.pkg.pauses).some(
    (p) => p.startDay <= todayDay && !Number.isFinite(p.endDay),
  );
  if (paused) {
    return {
      state: "paused",
      currentPackageId: current.pkg.id,
      currentStartedDate: dayDate(current.startDay),
      currentRemainingPills: rationalMilliToPills(currentRemainingMilli),
      sparePackages: states.length - currentIndex - 1,
      totalRemainingPills: rationalMilliToPills(totalRemainingMilli),
      remainingDays: null,
      runoutDate: null,
    };
  }
  return {
    state: "active",
    currentPackageId: current.pkg.id,
    currentStartedDate: dayDate(current.startDay),
    currentRemainingPills: rationalMilliToPills(currentRemainingMilli),
    sparePackages: states.length - currentIndex - 1,
    totalRemainingPills: rationalMilliToPills(totalRemainingMilli),
    remainingDays: Math.max(0, finalRunoutDay - todayDay),
    runoutDate: dayDate(finalRunoutDay),
  };
}
