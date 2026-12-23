import type { PublicTour } from "@waypoint/shared/api-types";

/** Tour moments worth a tag in Google Tag Manager; clicks on Next/Back stay internal. */
const PUSHED = new Set(["tour_started", "step_viewed", "tour_completed", "tour_skipped"]);

export interface TourMoment {
  eventName: string;
  tour: PublicTour;
  stepIndex?: number;
}

/**
 * Builds the data layer entry for a tour moment, or null for moments that aren't pushed.
 * Holds only the tour's own names and numbers: no visitor or user ids, so the site's own
 * tags decide who the visitor is (for example with the customer code it already pushes).
 */
export function dataLayerEntry(m: TourMoment): Record<string, unknown> | null {
  if (!PUSHED.has(m.eventName)) return null;
  const step = m.stepIndex !== undefined ? m.tour.steps[m.stepIndex] : undefined;
  return {
    event: `waypoint_${m.eventName}`,
    waypoint: {
      tour_id: m.tour.id,
      tour_name: m.tour.name,
      total_steps: m.tour.steps.length,
      ...(step ? { step_number: m.stepIndex! + 1, step_title: step.title } : {}),
    },
  };
}

/** Pushes to window.dataLayer only when the page already has one (Google Tag Manager is on). */
export function pushToDataLayer(
  m: TourMoment,
  w: { dataLayer?: unknown } = window as unknown as { dataLayer?: unknown },
) {
  const entry = dataLayerEntry(m);
  if (!entry || !Array.isArray(w.dataLayer)) return;
  try {
    w.dataLayer.push(entry);
  } catch {
    /* a broken data layer must never break the tour */
  }
}
