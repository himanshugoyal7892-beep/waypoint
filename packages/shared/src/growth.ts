/**
 * Helpers for the growth features: tour-site schedules, alert webhooks, goals and the
 * onboarding checklist. Pure functions, shared by the server, the dashboard and tests.
 */

/** Websites where tours show right now: switched on, and not past their end time. */
export function activeTourOrigins(
  tourOrigins: readonly string[],
  until: Readonly<Record<string, unknown>> | null | undefined,
  now: Date = new Date(),
): string[] {
  return tourOrigins.filter((o) => {
    const end = until?.[o];
    if (typeof end !== "string") return true;
    const t = Date.parse(end);
    return Number.isNaN(t) || t > now.getTime();
  });
}

/**
 * Webhook URLs Waypoint may call: https, a real host name (no IP addresses, localhost or
 * internal names), so a project setting can't be used to reach private networks.
 */
export function explainWebhookUrl(value: string): string | null {
  let u: URL;
  try {
    u = new URL(value);
  } catch {
    return "Enter a full https:// address.";
  }
  if (u.protocol !== "https:") return "The address must start with https://.";
  const host = u.hostname.toLowerCase();
  if (
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host) ||
    host.includes(":") ||
    host === "localhost" ||
    !host.includes(".") ||
    /\.(local|localhost|internal|lan|home|corp)$/.test(host)
  )
    return "Use a public web address (no IP addresses or internal names).";
  if (u.username || u.password) return "Remove the user name and password from the address.";
  return null;
}

/** Data layer event names that can be goals: letters, numbers, _ . - (like add_to_quote). */
export const GOAL_EVENT_PATTERN = /^[A-Za-z][\w.-]{0,63}$/;

export interface ChecklistItem {
  label: string;
  goal: string;
}

/** Keeps a CSV cell from being read as a formula by spreadsheet apps. */
export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: readonly string[], rows: readonly (readonly unknown[])[]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/** A/B variant for a visitor and tour: stable, about 50/50. */
export function abVariant(visitorId: string, tourId: string): "A" | "B" {
  let h = 2166136261;
  for (const ch of `${visitorId}:${tourId}`) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 2 === 0 ? "A" : "B";
}

/**
 * Websites with tours and their end times after an update. A website whose end time has
 * passed is off; if this update switches it on again, its old end time is cleared. End times
 * are only kept for websites that show tours.
 */
export function settleTourSchedule(
  current: { tourOrigins: string[]; until: Record<string, string> },
  tourOrigins: string[],
  originsSent: boolean,
  untilSent: Record<string, string> | undefined,
  now = new Date(),
) {
  const activeBefore = activeTourOrigins(current.tourOrigins, current.until, now);
  const until = { ...(untilSent ?? current.until) };
  let origins = [...tourOrigins];
  for (const [o, end] of Object.entries(until)) {
    if (Date.parse(end) > now.getTime()) continue;
    delete until[o];
    const switchedOnNow = originsSent && origins.includes(o) && !activeBefore.includes(o);
    if (!switchedOnNow) origins = origins.filter((x) => x !== o);
  }
  return {
    tourOrigins: origins,
    until: Object.fromEntries(Object.entries(until).filter(([o]) => origins.includes(o))),
  };
}

export interface GoalImpactRow {
  tourId: string;
  goal: string;
  finished: number;
  finishedReached: number;
  others: number;
  othersReached: number;
}

/**
 * How much more likely tour finishers were to reach a goal than visitors who left early.
 * Null until both groups have at least 5 visitors; Infinity when only finishers reached it.
 */
export function lift(row: GoalImpactRow): number | null {
  if (row.finished < 5 || row.others < 5) return null;
  const a = row.finishedReached / row.finished;
  const b = row.othersReached / row.others;
  if (b === 0) return a > 0 ? Infinity : null;
  return a / b;
}
