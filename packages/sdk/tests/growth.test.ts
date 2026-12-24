import type { PublicTour } from "@waypoint/shared/api-types";
import { abVariant } from "@waypoint/shared/growth";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GoalWatcher } from "../src/analytics/goals";
import { TourEngine, type EngineDeps } from "../src/runtime/engine";
import { personalize } from "../src/runtime/personalize";
import { safeStore } from "../src/storage";
import { ChecklistWidget, HelpButton } from "../src/ui/extras";
import { AR_LABELS, EN_LABELS, TourUI } from "../src/ui/tooltip";

type Step = PublicTour["steps"][number];
const step = (n: number, over: Partial<Step> = {}): Step => ({
  id: `s${n}`,
  stepOrder: n,
  title: `Title ${n}`,
  description: `Body ${n}`,
  cssSelector: `[data-tour-id="t${n}"]`,
  pageUrl: "/",
  placement: "BOTTOM",
  nextButtonLabel: "Next",
  backButtonLabel: "Back",
  allowSkip: true,
  ...over,
});
const tour = (over: Partial<PublicTour> = {}): PublicTour => ({
  id: "tour1",
  version: 1,
  name: "Journey · Demo",
  triggerType: "AUTO",
  frequency: "ALWAYS",
  startUrl: "/",
  steps: [step(1), step(2)],
  ...over,
});
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
function addTargets(...ids: string[]) {
  for (const id of ids) {
    const b = document.createElement("button");
    b.setAttribute("data-tour-id", id);
    document.body.append(b);
  }
}
function setup(tours: PublicTour[]) {
  const events: { eventName: string; stepOrder?: number; variant?: string; value?: number }[] = [];
  const deps: EngineDeps = {
    loadTours: vi.fn(async () => tours),
    analytics: { track: (e) => events.push(e), flush: vi.fn() },
    local: safeStore("local"),
    session: safeStore("session"),
    navigate: vi.fn(),
    findTimeoutMs: 80,
  };
  return { engine: new TourEngine(deps), events };
}
const rootOf = (attr: string) => document.querySelector(`[${attr}]`)?.shadowRoot ?? null;
const names = (e: { eventName: string }[]) => e.map((x) => x.eventName);
function clickIn(root: ShadowRoot | null, text: string) {
  Array.from(root!.querySelectorAll<HTMLButtonElement>("button"))
    .find((b) => b.textContent?.includes(text) || b.getAttribute("aria-label") === text)!
    .click();
}

beforeEach(() => {
  history.replaceState({}, "", "/");
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
    x: 100,
    y: 100,
    top: 100,
    left: 100,
    width: 120,
    height: 40,
    right: 220,
    bottom: 140,
    toJSON: () => ({}),
  } as DOMRect);
});
afterEach(() => {
  TourUI.destroyAll();
  TourUI.labels = EN_LABELS;
  for (const n of document.documentElement.querySelectorAll(
    "[data-ptour-banner],[data-ptour-hotspot],[data-ptour-help],[data-ptour-checklist]",
  ))
    n.remove();
  document.body.textContent = "";
  document.documentElement.lang = "";
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe("tours made for this visitor", () => {
  it("leaves out the other device's steps and keeps server step numbers", () => {
    vi.spyOn(window, "matchMedia").mockReturnValue({ matches: true } as MediaQueryList); // desktop
    const [t] = personalize(
      [tour({ steps: [step(1), step(2, { device: "MOBILE" }), step(3, { device: "DESKTOP" })] })],
      "v_1",
    );
    expect(t!.steps.map((s) => s.stepOrder)).toEqual([1, 3]);
  });

  it("uses Arabic text on Arabic pages, falling back to the main text", () => {
    document.documentElement.lang = "ar";
    const [t] = personalize([tour({ steps: [step(1, { titleAr: "مرحبا" }), step(2)] })], "v_1");
    expect(t!.steps[0]!.title).toBe("مرحبا");
    expect(t!.steps[1]!.title).toBe("Title 2");
  });

  it("splits visitors into A and B and gives group B the B text", () => {
    const id = ["v_a", "v_b", "v_c", "v_d", "v_e", "v_f"].find(
      (v) => abVariant(v, "tour1") === "B",
    )!;
    const [t] = personalize([tour({ abTest: true, steps: [step(1, { titleB: "Shorter" })] })], id);
    expect(t!.variant).toBe("B");
    expect(t!.steps[0]!.title).toBe("Shorter");
    const share = Array.from({ length: 400 }, (_, i) => abVariant(`v_${i}`, "tour1")).filter(
      (v) => v === "B",
    ).length;
    expect(share).toBeGreaterThan(160);
    expect(share).toBeLessThan(240);
  });

  it("records the variant on every event of an A/B tour", async () => {
    addTargets("t1", "t2");
    const { engine, events } = setup([{ ...tour({ abTest: true }), variant: "A" } as PublicTour]);
    await engine.evaluate();
    await tick();
    expect(events.length).toBeGreaterThan(0);
    expect(events.every((e) => e.variant === "A")).toBe(true);
  });
});

describe("Was this helpful?", () => {
  it("asks on the last step and records the answer, then finishes", async () => {
    addTargets("t1", "t2");
    const { engine, events } = setup([tour({ askFeedback: true })]);
    await engine.evaluate();
    await tick();
    expect(rootOf("data-ptour-host")!.querySelector(".feedback")).toBeNull();
    clickIn(rootOf("data-ptour-host"), "Next");
    await tick(20);
    expect(rootOf("data-ptour-host")!.querySelector(".feedback")?.textContent).toContain(
      "Was this helpful?",
    );
    clickIn(rootOf("data-ptour-host"), "Yes");
    await tick();
    const fb = events.find((e) => e.eventName === "feedback_given");
    expect(fb?.value).toBe(1);
    expect(names(events)).toContain("tour_completed");
  });
});

describe("banners and hotspots", () => {
  it("shows a banner at once; its button finishes it", async () => {
    const { engine, events } = setup([
      tour({
        kind: "BANNER",
        steps: [step(1, { cssSelector: "body", title: "New", nextButtonLabel: "See deals" })],
      }),
    ]);
    await engine.evaluate();
    await tick();
    const bar = rootOf("data-ptour-banner")!.querySelector(".bar")!;
    expect(bar.textContent).toContain("New");
    clickIn(rootOf("data-ptour-banner"), "See deals");
    expect(names(events)).toEqual([
      "tour_started",
      "step_viewed",
      "next_clicked",
      "tour_completed",
    ]);
    expect(document.querySelector("[data-ptour-banner]")).toBeNull();
  });

  it("closing a banner counts as skipped", async () => {
    const { engine, events } = setup([
      tour({ kind: "BANNER", steps: [step(1, { cssSelector: "body" })] }),
    ]);
    await engine.evaluate();
    await tick();
    clickIn(rootOf("data-ptour-banner"), "Close");
    expect(names(events)).toContain("tour_skipped");
  });

  it("shows a hotspot dot; clicking it opens the tip, which finishes the tour", async () => {
    addTargets("t1");
    const { engine, events } = setup([
      tour({ kind: "HOTSPOT", steps: [step(1, { nextButtonLabel: "Got it" })] }),
    ]);
    await engine.evaluate();
    await tick(20);
    expect(
      document.querySelector("[data-ptour-host]")?.shadowRoot?.querySelector(".tooltip"),
    ).toBeFalsy();
    rootOf("data-ptour-hotspot")!.querySelector<HTMLButtonElement>(".dot")!.click();
    await tick();
    expect(document.querySelector("[data-ptour-hotspot]")).toBeNull();
    const tip = rootOf("data-ptour-host")!;
    expect(tip.querySelector(".title")?.textContent).toBe("Title 1");
    clickIn(tip, "Got it");
    expect(names(events)).toEqual([
      "tour_started",
      "step_viewed",
      "next_clicked",
      "tour_completed",
    ]);
  });
});

describe("help button and checklist", () => {
  it("lists the page's tours and starts the one picked", () => {
    const start = vi.fn();
    const help = new HelpButton(start);
    help.update([{ id: "t1", name: "Request a quote" }], true);
    const root = rootOf("data-ptour-help")!;
    clickIn(root, "Help");
    clickIn(rootOf("data-ptour-help"), "Request a quote");
    expect(start).toHaveBeenCalledWith("t1");
    help.update([], true);
    expect(document.querySelector("[data-ptour-help]")).toBeNull();
  });

  it("shows checklist progress and hides when everything is done", () => {
    const w = new ChecklistWidget();
    w.update({
      title: "Get started",
      items: [
        { label: "First search", done: true },
        { label: "First quote", done: false },
      ],
    });
    expect(rootOf("data-ptour-checklist")!.textContent).toContain("Get started · 1/2");
    w.update({ title: "Get started", items: [{ label: "First search", done: true }] });
    expect(document.querySelector("[data-ptour-checklist]")).toBeNull();
  });
});

describe("goals from the data layer", () => {
  it("reports only goal names the project counts, never the event's data", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 202 }));
    const w = window as unknown as { dataLayer?: unknown[] };
    w.dataLayer = [{ event: "page_view" }, { event: "add_to_quote", email: "x@y.z" }];
    const reached: string[] = [];
    const g = new GoalWatcher(
      "https://api.test/goals",
      "pk_x",
      () => ({ visitorId: "v_1", sessionId: "s_1" }),
      (n) => reached.push(n),
    );
    g.setGoals(["add_to_quote", "purchase"]);
    (w.dataLayer as { push(x: unknown): void }).push({
      event: "purchase",
      value: 999,
      items: ["a"],
    });
    (w.dataLayer as { push(x: unknown): void }).push({ event: "view_item" });
    g.flush();
    expect(reached).toEqual(["add_to_quote", "purchase"]);
    const body = JSON.parse(String(fetchSpy.mock.calls[0]![1]!.body));
    expect(body.goals.map((x: { name: string }) => x.name)).toEqual(["add_to_quote", "purchase"]);
    expect(JSON.stringify(body)).not.toMatch(/x@y\.z|999|items/);
    delete w.dataLayer;
  });
});

describe("Arabic pages", () => {
  it("uses Arabic button words when the step keeps the default labels", async () => {
    TourUI.labels = AR_LABELS;
    addTargets("t1", "t2");
    const { engine } = setup([tour()]);
    await engine.evaluate();
    await tick();
    const texts = Array.from(rootOf("data-ptour-host")!.querySelectorAll("button")).map(
      (b) => b.textContent,
    );
    expect(texts).toContain("التالي");
    expect(texts).toContain("تخطي");
  });
});
