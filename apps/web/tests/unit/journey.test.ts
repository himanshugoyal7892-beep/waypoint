import { describe, expect, it } from "vitest";
import {
  buildJourney,
  pagePath,
  visitorLabel,
  type JourneyRow,
  type TourInfo,
} from "@/server/analytics/journey";

const T0 = Date.parse("2026-12-24T08:00:00Z");
const at = (min: number) => new Date(T0 + min * 60_000);
const row = (o: Partial<JourneyRow> & Pick<JourneyRow, "eventName">): JourneyRow => ({
  occurredAt: at(0),
  tourId: "rfq2",
  stepId: null,
  stepOrder: null,
  sessionId: "s1",
  currentUrl: "https://uat.example/en-ae_rme/p/tab-a11-p",
  errorCode: null,
  ...o,
});
const tours = new Map<string, TourInfo>([
  [
    "rfq2",
    {
      name: "RFQ 2 · Request a quote",
      totalSteps: 4,
      stepTitles: new Map([
        ["st1", "Need a better price?"],
        ["st2", "Your target price"],
      ]),
    },
  ],
  ["cart", { name: "Buy · Your cart", totalSteps: 6, stepTitles: new Map() }],
]);

describe("visitor journey", () => {
  it("labels partners and anonymous visitors by the start of their salted key", () => {
    expect(visitorLabel("3f9a12c4" + "0".repeat(56), true)).toBe("Partner 3f9a12c4");
    expect(visitorLabel("ab12cd34" + "0".repeat(56), false)).toBe("Visitor ab12cd34");
    expect(pagePath("https://uat.example/en-ae_rme/cart")).toBe("/en-ae_rme/cart");
  });

  it("groups events into visits, newest first, with step titles and pages", () => {
    const j = buildJourney(
      [
        row({ eventName: "tour_started", occurredAt: at(0) }),
        row({ eventName: "step_viewed", stepId: "st1", stepOrder: 1, occurredAt: at(0.1) }),
        row({ eventName: "step_viewed", stepId: "st2", stepOrder: 2, occurredAt: at(1) }),
        row({
          eventName: "tour_started",
          tourId: "cart",
          sessionId: "s2",
          currentUrl: "https://uat.example/en-ae_rme/cart",
          occurredAt: at(120),
        }),
      ],
      tours,
    );
    expect(j.visits.map((v) => v.sessionId)).toEqual(["s2", "s1"]);
    const s1 = j.visits[1]!;
    expect(s1.pages).toEqual(["/en-ae_rme/p/tab-a11-p"]);
    expect(s1.events[2]).toMatchObject({
      stepOrder: 2,
      stepTitle: "Your target price",
      totalSteps: 4,
      tourName: "RFQ 2 · Request a quote",
    });
  });

  it("works out how each tour ended from its latest run", () => {
    const j = buildJourney(
      [
        row({ eventName: "tour_started", occurredAt: at(0) }),
        row({ eventName: "step_viewed", stepOrder: 1, occurredAt: at(1) }),
        row({ eventName: "tour_skipped", stepOrder: 1, occurredAt: at(2) }),
        row({ eventName: "tour_started", occurredAt: at(10) }),
        row({ eventName: "step_viewed", stepOrder: 3, occurredAt: at(11) }),
        row({ eventName: "tour_started", tourId: "cart", occurredAt: at(20) }),
        row({ eventName: "element_not_found", tourId: "cart", stepOrder: 2, occurredAt: at(21) }),
        row({ eventName: "tour_started", tourId: "gone", occurredAt: at(30) }),
        row({ eventName: "tour_completed", tourId: "gone", occurredAt: at(31) }),
      ],
      tours,
    );
    const by = Object.fromEntries(j.tours.map((t) => [t.tourId, t]));
    expect(by.rfq2).toMatchObject({ outcome: "left", starts: 2, furthestStep: 3 });
    expect(by.cart).toMatchObject({ outcome: "problem", furthestStep: 2 });
    expect(by.gone).toMatchObject({ outcome: "finished", tourName: "Deleted tour" });
    // Most recent tour first.
    expect(j.tours[0]!.tourId).toBe("gone");
  });

  it("marks a finished tour as fully reached", () => {
    const j = buildJourney(
      [
        row({ eventName: "tour_started", occurredAt: at(0) }),
        row({ eventName: "tour_completed", stepOrder: 4, occurredAt: at(2) }),
      ],
      tours,
    );
    expect(j.tours[0]).toMatchObject({ outcome: "finished", furthestStep: 4 });
  });
});
