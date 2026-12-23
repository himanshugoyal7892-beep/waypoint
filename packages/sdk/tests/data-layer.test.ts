import type { PublicTour } from "@waypoint/shared/api-types";
import { describe, expect, it } from "vitest";
import { dataLayerEntry, pushToDataLayer } from "../src/analytics/data-layer";

const tour: PublicTour = {
  id: "tour1",
  version: 1,
  name: "RFQ 2 · Request a quote",
  triggerType: "AUTO",
  frequency: "ALWAYS",
  startUrl: "/p/*",
  steps: [1, 2].map((n) => ({
    id: `s${n}`,
    stepOrder: n,
    title: `Step ${n}`,
    description: "",
    cssSelector: `#s${n}`,
    pageUrl: "/p/*",
    placement: "AUTO" as const,
    nextButtonLabel: "Next",
    backButtonLabel: "Back",
    allowSkip: true,
  })),
};

describe("tour events for Google Tag Manager", () => {
  it("describes a step view with the tour's names and numbers only", () => {
    expect(dataLayerEntry({ eventName: "step_viewed", tour, stepIndex: 1 })).toEqual({
      event: "waypoint_step_viewed",
      waypoint: {
        tour_id: "tour1",
        tour_name: "RFQ 2 · Request a quote",
        total_steps: 2,
        step_number: 2,
        step_title: "Step 2",
      },
    });
  });

  it("pushes starts, completions and skips, but not Next/Back clicks", () => {
    expect(dataLayerEntry({ eventName: "tour_started", tour })?.event).toBe(
      "waypoint_tour_started",
    );
    expect(dataLayerEntry({ eventName: "tour_completed", tour })?.event).toBe(
      "waypoint_tour_completed",
    );
    expect(dataLayerEntry({ eventName: "tour_skipped", tour, stepIndex: 0 })?.event).toBe(
      "waypoint_tour_skipped",
    );
    expect(dataLayerEntry({ eventName: "next_clicked", tour, stepIndex: 0 })).toBeNull();
  });

  it("only pushes when the page already has a data layer", () => {
    const withLayer = { dataLayer: [] as unknown[] };
    pushToDataLayer({ eventName: "tour_started", tour }, withLayer);
    expect(withLayer.dataLayer).toHaveLength(1);
    const without: { dataLayer?: unknown } = {};
    pushToDataLayer({ eventName: "tour_started", tour }, without);
    expect(without.dataLayer).toBeUndefined();
  });
});
