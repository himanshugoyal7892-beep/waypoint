/**
 * Pure helpers for the per-visitor journey view. Visitors are shown by a short piece of their
 * salted key; Waypoint never stores names, emails or the site's own user ids.
 */

export type JourneyEventName =
  | "tour_started"
  | "step_viewed"
  | "next_clicked"
  | "back_clicked"
  | "tour_skipped"
  | "tour_completed"
  | "element_not_found"
  | "tour_error"
  | "feedback_given";

export interface JourneyRow {
  occurredAt: Date;
  eventName: JourneyEventName;
  tourId: string;
  stepId: string | null;
  stepOrder: number | null;
  sessionId: string;
  currentUrl: string;
  errorCode: string | null;
  /** "Was this helpful?" answer: 1 yes, -1 no. */
  value?: number | null;
}

export interface TourInfo {
  name: string;
  totalSteps: number;
  stepTitles: ReadonlyMap<string, string>;
}

export interface JourneyEvent {
  at: string;
  eventName: JourneyEventName;
  tourId: string;
  tourName: string;
  stepOrder: number | null;
  stepTitle: string | null;
  totalSteps: number;
  page: string;
  value?: number | null;
}

export interface JourneyVisit {
  sessionId: string;
  startedAt: string;
  endedAt: string;
  pages: string[];
  events: JourneyEvent[];
}

export type TourOutcomeKind = "finished" | "skipped" | "left" | "problem";

export interface TourOutcome {
  tourId: string;
  tourName: string;
  totalSteps: number;
  starts: number;
  /** Furthest step reached, across all starts. */
  furthestStep: number;
  outcome: TourOutcomeKind;
  lastAt: string;
}

export interface Journey {
  visits: JourneyVisit[];
  tours: TourOutcome[];
}

export function visitorLabel(visitorKey: string, identified: boolean): string {
  return `${identified ? "Partner" : "Visitor"} ${visitorKey.slice(0, 8)}`;
}

/** Path of a tracked URL (already origin + path only). */
export function pagePath(url: string): string {
  try {
    return new URL(url).pathname || "/";
  } catch {
    return url;
  }
}

/**
 * Orders events, groups them into visits (by session) and works out how each tour ended for
 * this visitor: its latest start decides (finished, skipped, a problem, or left part-way).
 */
export function buildJourney(rows: readonly JourneyRow[], tours: ReadonlyMap<string, TourInfo>) {
  const sorted = [...rows].sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());
  const visits = new Map<string, JourneyVisit>();
  const outcomes = new Map<string, TourOutcome>();

  for (const r of sorted) {
    const info = tours.get(r.tourId);
    const at = r.occurredAt.toISOString();
    const page = pagePath(r.currentUrl);
    const ev: JourneyEvent = {
      at,
      eventName: r.eventName,
      tourId: r.tourId,
      tourName: info?.name ?? "Deleted tour",
      stepOrder: r.stepOrder,
      stepTitle: r.stepId ? (info?.stepTitles.get(r.stepId) ?? null) : null,
      totalSteps: info?.totalSteps ?? 0,
      page,
      ...(r.value != null ? { value: r.value } : {}),
    };
    const v = visits.get(r.sessionId) ?? {
      sessionId: r.sessionId,
      startedAt: at,
      endedAt: at,
      pages: [],
      events: [],
    };
    v.endedAt = at;
    if (v.pages.at(-1) !== page) v.pages.push(page);
    v.events.push(ev);
    visits.set(r.sessionId, v);

    const o = outcomes.get(r.tourId) ?? {
      tourId: r.tourId,
      tourName: ev.tourName,
      totalSteps: ev.totalSteps,
      starts: 0,
      furthestStep: 0,
      outcome: "left" as TourOutcomeKind,
      lastAt: at,
    };
    o.lastAt = at;
    if (r.stepOrder) o.furthestStep = Math.max(o.furthestStep, r.stepOrder);
    if (r.eventName === "tour_started") {
      o.starts++;
      o.outcome = "left";
    } else if (r.eventName === "tour_completed") {
      o.outcome = "finished";
      o.furthestStep = Math.max(o.furthestStep, o.totalSteps);
    } else if (r.eventName === "tour_skipped") o.outcome = "skipped";
    else if (
      (r.eventName === "element_not_found" || r.eventName === "tour_error") &&
      o.outcome === "left"
    )
      o.outcome = "problem";
    outcomes.set(r.tourId, o);
  }

  return {
    // Newest visit first; events inside a visit stay in time order.
    visits: [...visits.values()].sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
    tours: [...outcomes.values()].sort((a, b) => b.lastAt.localeCompare(a.lastAt)),
  } satisfies Journey;
}
