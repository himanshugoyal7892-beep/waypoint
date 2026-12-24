import type { PublicTour } from "@waypoint/shared/api-types";
import { DESKTOP_MIN_WIDTH } from "@waypoint/shared/enums";
import { matchPathPattern, normalizePathname } from "@waypoint/shared/url";
import type { EventQueue, TrackInput } from "../analytics/queue";
import { readJson, type KeyValueStore } from "../storage";
import { showBanner, showHotspot } from "../ui/extras";
import { TourUI } from "../ui/tooltip";
import { findElement, isInViewport, isUncovered, type FindResult } from "./find-element";

export interface EngineDeps {
  /** `fresh` skips any cached copy (used when a linked tour was published moments ago). */
  loadTours(path: string, fresh?: boolean): Promise<PublicTour[]>;
  /** At most this many automatic tours per visit (null/undefined = no limit). */
  maxAutoToursPerVisit?(): number | null;
  /**
   * Automatic tours the server says this visitor may see in this visit (audience, timing and
   * date rules). Null means "unknown" (old server, offline): fall back to once per browser.
   */
  eligibleTours?(): Promise<Set<string> | null>;
  analytics: Pick<EventQueue, "track" | "flush">;
  local: KeyValueStore;
  session: KeyValueStore;
  navigate(path: string): void;
  log?(message: string): void;
  findTimeoutMs?: number;
  /** Every recorded moment, with the tour itself (for example to tell Google Tag Manager). */
  onEvent?(moment: {
    eventName: TrackInput["eventName"];
    tour: PublicTour;
    stepIndex?: number;
  }): void;
}

interface Progress {
  tourId: string;
  version: number;
  stepIndex: number;
}

interface Active {
  tour: PublicTour & { variant?: "A" | "B" };
  index: number;
  ui: TourUI;
  /** A banner or hotspot dot shown instead of (or before) the tip. */
  extra?: { destroy(): void };
  abort: AbortController;
  /** Set while navigating to another page for the current step (cross-page Next/Back). */
  pendingDirection: 1 | -1 | null;
}

const currentPath = () => normalizePathname(location.pathname);
/** A step's page can be a pattern (`/p/*`), so one step covers every matching page. */
const onThisPage = (pageUrl: string) => matchPathPattern(pageUrl, currentPath());
/** A pattern names no single page, so the script can't send the visitor there. */
const canNavigateTo = (pageUrl: string) => !pageUrl.includes("*");

/**
 * Runs tours: decides eligibility, shows steps, handles navigation across pages and SPA route
 * changes, persists progress, and records analytics. Every public method is exception-safe.
 */
export class TourEngine {
  private active: Active | null = null;
  private tours: PublicTour[] = [];
  private toursPath: string | null = null;
  private generation = 0;

  constructor(private readonly deps: EngineDeps) {}

  /** Called on load and on every URL change. */
  async evaluate(): Promise<void> {
    const gen = ++this.generation;
    try {
      const path = currentPath();
      if (this.toursPath !== path) {
        this.tours = await this.deps.loadTours(path);
        this.toursPath = path;
      }
      if (gen !== this.generation) return;

      const progress = readJson<Progress>(this.deps.session, "active");
      if (this.active) {
        const { tour, index, pendingDirection } = this.active;
        if (onThisPage(tour.steps[index]!.pageUrl)) {
          // Arrived on the page of a step we navigated to (in-app navigation keeps the script alive).
          if (pendingDirection) {
            this.active.pendingDirection = null;
            this.safeShow(index, pendingDirection);
          }
          return;
        }
        // The visitor navigated themselves, typically by clicking what the step pointed at.
        const next = tour.steps[index + 1];
        if (next && onThisPage(next.pageUrl)) return this.safeShow(index + 1, 1);
        this.active.ui.hide();
        return;
      }
      if (progress) {
        const tour = this.tours.find((t) => t.id === progress.tourId);
        if (!tour || tour.version !== progress.version) {
          this.deps.session.remove("active");
        } else {
          const at = [progress.stepIndex, progress.stepIndex + 1].find(
            (i) => tour.steps[i] && onThisPage(tour.steps[i]!.pageUrl),
          );
          if (at !== undefined) return void this.begin(tour, at, false);
          return; // in progress, but not on this page
        }
      }
      const candidates = this.tours.filter(
        (t) =>
          t.triggerType === "AUTO" &&
          t.steps.length > 0 &&
          !this.deps.session.get(`shown:${t.id}`) &&
          deviceMatches(t.device) &&
          matchPathPattern(t.startUrl, currentPath()) &&
          onThisPage(t.steps[0]!.pageUrl),
      );
      if (!candidates.length) return;
      const limit = this.deps.maxAutoToursPerVisit?.() ?? null;
      if (limit !== null && Number(this.deps.session.get("autoCount") ?? 0) >= limit) return;
      const allowed = this.deps.eligibleTours ? await this.deps.eligibleTours() : null;
      if (gen !== this.generation || this.active) return;
      const eligible = candidates.find((t) =>
        allowed
          ? allowed.has(t.id) &&
            // "Once" tours also honour this browser's memory from before targeting existed.
            !(t.frequency === "ONCE" && this.deps.local.get(`seen:${t.id}`))
          : t.frequency === "ALWAYS" || !this.deps.local.get(`seen:${t.id}`),
      );
      if (eligible) {
        this.deps.session.set(
          "autoCount",
          String(Number(this.deps.session.get("autoCount") ?? 0) + 1),
        );
        this.begin(eligible, 0, true);
      }
    } catch (err) {
      this.deps.log?.(`evaluate failed: ${String(err)}`);
    }
  }

  /** window.ProductTour.start(tourId): starts any published tour, even if seen before. */
  async start(tourId: string): Promise<boolean> {
    try {
      if (this.toursPath !== currentPath()) {
        this.tours = await this.deps.loadTours(currentPath());
        this.toursPath = currentPath();
      }
      let tour = this.tours.find((t) => t.id === tourId);
      if (!tour) {
        this.tours = await this.deps.loadTours(currentPath(), true);
        this.toursPath = currentPath();
        tour = this.tours.find((t) => t.id === tourId);
      }
      if (!tour || !tour.steps.length) {
        this.deps.log?.(`tour ${tourId} is not available on this page`);
        return false;
      }
      this.end();
      if (!onThisPage(tour.steps[0]!.pageUrl) && !canNavigateTo(tour.steps[0]!.pageUrl)) {
        this.deps.log?.(`tour ${tourId} starts on pages like ${tour.steps[0]!.pageUrl}; open one`);
        return false;
      }
      if (!onThisPage(tour.steps[0]!.pageUrl)) {
        this.track(tour, "tour_started");
        this.saveProgress(tour, 0);
        this.deps.analytics.flush(true);
        this.deps.navigate(tour.steps[0]!.pageUrl);
        return true;
      }
      this.begin(tour, 0, true);
      return true;
    } catch (err) {
      this.deps.log?.(`start failed: ${String(err)}`);
      return false;
    }
  }

  /** window.ProductTour.stop(): closes the tour without recording a skip. */
  stop() {
    this.end();
  }

  /** window.ProductTour.reset(): forgets completed/skipped tours and progress for this visitor. */
  reset() {
    for (const t of this.tours) {
      this.deps.local.remove(`seen:${t.id}`);
      this.deps.session.remove(`shown:${t.id}`);
    }
    this.deps.session.remove("active");
    this.deps.session.remove("autoCount");
  }

  /** Step-by-step tours available on this page (for the help button). */
  get pageTours(): { id: string; name: string }[] {
    return this.tours
      .filter((t) => (t.kind ?? "TOUR") === "TOUR" && t.steps.length > 0)
      .filter((t) => onThisPage(t.steps[0]!.pageUrl))
      .map((t) => ({ id: t.id, name: t.name.split(" · ").pop() ?? t.name }));
  }

  get isActive() {
    return this.active !== null;
  }

  /** The UI shadow root while a tour is showing (for tests). */
  get shadowRoot(): ShadowRoot | null {
    return this.active?.ui.shadow ?? null;
  }

  private begin(tour: PublicTour, index: number, fresh: boolean) {
    const ui = new TourUI({
      onNext: () => this.guard(() => this.next()),
      onBack: () => this.guard(() => this.back()),
      onSkip: () => this.guard(() => this.skip()),
      // The step's element went away (a drawer closed, a list re-rendered): look for it
      // again, the same way the step was first shown.
      onTargetLost: () =>
        this.guard(() => {
          const a = this.active;
          if (a && !a.extra) this.safeShow(a.index, 1);
        }),
      onFeedback: (value) =>
        this.guard(() => {
          const a = this.active;
          if (!a) return;
          this.track(a.tour, "feedback_given", undefined, undefined, value);
          this.next();
        }),
    });
    ui.hide();
    this.active = { tour, index, ui, abort: new AbortController(), pendingDirection: null };
    if (fresh) {
      this.track(tour, "tour_started");
      // Never auto-show the same tour twice in one visit, whatever the rules allow.
      this.deps.session.set(`shown:${tour.id}`, "1");
    }
    if (tour.kind === "BANNER") return this.showBannerTour(this.active);
    if (tour.kind === "HOTSPOT") {
      void this.showHotspotTour(this.active).catch((err: unknown) => this.fail(err));
      return;
    }
    this.safeShow(index, 1);
  }

  /** A banner: shown at once; its button counts as finished, × as skipped. */
  private showBannerTour(a: Active) {
    const step = a.tour.steps[0]!;
    this.saveProgress(a.tour, 0);
    a.extra = showBanner({
      title: step.title,
      text: step.description,
      button: step.nextButtonLabel && step.nextButtonLabel !== "Next" ? step.nextButtonLabel : "OK",
      link: step.linkUrl ?? "",
      onAction: () => this.guard(() => this.next()),
      onClose: () => this.guard(() => this.skip()),
    });
    this.track(a.tour, "step_viewed", 0);
  }

  /** A hotspot: a pulsing dot on the element; clicking it opens the one-step tip. */
  private async showHotspotTour(a: Active) {
    const step = a.tour.steps[0]!;
    this.saveProgress(a.tour, 0);
    const found = await findElement(step.cssSelector, {
      signal: a.abort.signal,
      timeoutMs: a.tour.waitMs ?? this.deps.findTimeoutMs ?? 5000,
    });
    if (a.abort.signal.aborted || this.active !== a) return;
    if (!found.element) {
      this.track(a.tour, "element_not_found", 0, found.reason);
      return this.end();
    }
    const el = found.element;
    a.extra = showHotspot(el, step.title, () =>
      this.guard(() => {
        if (this.active !== a) return;
        a.extra?.destroy();
        a.extra = undefined;
        bringIntoView(el, true);
        a.ui.show(el, { step, index: 0, total: 1, feedback: !!a.tour.askFeedback });
        this.track(a.tour, "step_viewed", 0);
      }),
    );
  }

  private safeShow(index: number, direction: 1 | -1) {
    this.showStep(index, direction).catch((err: unknown) => this.fail(err));
  }

  private guard(fn: () => void) {
    try {
      fn();
    } catch (err) {
      this.fail(err);
    }
  }

  /** Shows step `index`; if its element is missing, moves on in `direction`. */
  private async showStep(index: number, direction: 1 | -1): Promise<void> {
    const a = this.active;
    if (!a) return;
    a.abort.abort();
    a.abort = new AbortController();
    const { signal } = a.abort;
    const step = a.tour.steps[index];
    if (!step) return this.end();
    a.index = index;
    this.saveProgress(a.tour, index);
    a.ui.hide();

    const found: FindResult = await findElement(step.cssSelector, {
      signal,
      timeoutMs: a.tour.waitMs ?? this.deps.findTimeoutMs ?? 5000,
    });
    if (signal.aborted || this.active !== a) return;
    if (!found.element) {
      this.track(a.tour, "element_not_found", index, found.reason);
      const fallback = index + direction;
      if (a.tour.steps[fallback] && onThisPage(a.tour.steps[fallback]!.pageUrl))
        return this.showStep(fallback, direction);
      return this.end(); // nothing left to show here: end gracefully
    }
    bringIntoView(found.element, true);
    a.ui.show(found.element, {
      step,
      index,
      total: a.tour.steps.length,
      feedback: !!a.tour.askFeedback && index === a.tour.steps.length - 1,
    });
    keepInViewWhilePageSettles(found.element, signal);
    this.track(a.tour, "step_viewed", index);
    if (step.advanceOnClick) {
      // Removed with the step's signal, so a click on a later step never counts twice.
      found.element.addEventListener(
        "click",
        () => this.guard(() => this.advanceAfterClick(a, index)),
        {
          once: true,
          signal,
        },
      );
    }
  }

  /** The visitor clicked what the step highlights: go on, the way Next would. */
  private advanceAfterClick(a: Active, index: number) {
    if (this.active !== a || a.index !== index) return;
    const target = a.tour.steps[index + 1];
    // Last step, or the next one is on this page (it may appear because of the click).
    if (!target || onThisPage(target.pageUrl)) return this.next();
    // The click usually navigates by itself: remember where we are and let it happen.
    this.track(a.tour, "next_clicked", index);
    a.index = index + 1;
    a.pendingDirection = 1;
    this.saveProgress(a.tour, index + 1);
    this.deps.analytics.flush(true);
    a.ui.hide();
  }

  private next() {
    const a = this.active;
    if (!a) return;
    this.track(a.tour, "next_clicked", a.index);
    if (a.index >= a.tour.steps.length - 1) {
      this.track(a.tour, "tour_completed");
      this.deps.local.set(`seen:${a.tour.id}`, "completed");
      return this.end();
    }
    this.go(a, a.index + 1, 1);
  }

  private back() {
    const a = this.active;
    if (!a || a.index === 0) return;
    this.track(a.tour, "back_clicked", a.index);
    this.go(a, a.index - 1, -1);
  }

  private go(a: Active, index: number, direction: 1 | -1) {
    const target = a.tour.steps[index]!;
    if (onThisPage(target.pageUrl)) return this.safeShow(index, direction);
    // Cross-page step: persist progress, flush analytics, then navigate (approved decision 11).
    a.index = index;
    a.pendingDirection = direction;
    this.saveProgress(a.tour, index);
    this.deps.analytics.flush(true);
    a.ui.hide();
    // A pattern step (e.g. any product page) waits until the visitor opens a matching page.
    if (canNavigateTo(target.pageUrl)) this.deps.navigate(target.pageUrl);
  }

  private skip() {
    const a = this.active;
    if (!a) return;
    this.track(a.tour, "tour_skipped", a.index);
    this.deps.local.set(`seen:${a.tour.id}`, "skipped");
    this.end();
  }

  /** Removes all UI and clears progress. */
  private end() {
    const a = this.active;
    if (!a) return;
    this.active = null;
    a.abort.abort();
    a.extra?.destroy();
    a.ui.destroy();
    this.deps.session.remove("active");
  }

  private saveProgress(tour: PublicTour, stepIndex: number) {
    this.deps.session.set(
      "active",
      JSON.stringify({ tourId: tour.id, version: tour.version, stepIndex } satisfies Progress),
    );
  }

  private track(
    tour: PublicTour & { variant?: "A" | "B" },
    eventName: TrackInput["eventName"],
    stepIndex?: number,
    errorCode?: string,
    value?: 1 | -1,
  ) {
    const step = stepIndex !== undefined ? tour.steps[stepIndex] : undefined;
    this.deps.analytics.track({
      eventName,
      tourId: tour.id,
      tourVersion: tour.version,
      ...(step ? { stepId: step.id, stepOrder: step.stepOrder } : {}),
      ...(errorCode ? { errorCode } : {}),
      ...(tour.variant ? { variant: tour.variant } : {}),
      ...(value !== undefined ? { value } : {}),
    });
    try {
      this.deps.onEvent?.({ eventName, tour, stepIndex });
    } catch {
      /* a listener must never break the tour */
    }
  }

  /** Full teardown (used by ProductTour.stop and on fatal errors). */
  destroy() {
    this.generation++;
    this.end();
  }

  /** Records an unexpected failure and removes the UI. */
  fail(err: unknown) {
    const a = this.active;
    if (a) this.track(a.tour, "tour_error", a.index, "runtime_error");
    this.deps.log?.(`tour error: ${String(err)}`);
    this.end();
  }
}

/** Desktop/mobile targeting, by viewport width (matches how most sites switch layout). */
export function deviceMatches(device: PublicTour["device"]): boolean {
  if (!device || device === "ANY") return true;
  const desktop =
    window.matchMedia?.(`(min-width: ${DESKTOP_MIN_WIDTH}px)`).matches ??
    window.innerWidth >= DESKTOP_MIN_WIDTH;
  return device === "DESKTOP" ? desktop : !desktop;
}

/** Room the highlight and tip need between the element and the window's edges. */
const VIEW_MARGIN = 24;

/** Elements taller than this (most of the window) are shown from their top. */
const isTall = (el: Element) =>
  el.getBoundingClientRect().height > window.innerHeight - VIEW_MARGIN * 4;

/**
 * Scrolls the element to the middle of the window when it's off screen, too close to an
 * edge, or hidden under something such as a sticky header. Tall elements are shown from
 * their top so the tip has somewhere to go.
 */
function bringIntoView(el: Element, smoothAllowed: boolean): void {
  const tall = isTall(el);
  const ok = tall
    ? el.getBoundingClientRect().top >= 0 &&
      el.getBoundingClientRect().top < window.innerHeight / 2 &&
      isUncovered(el)
    : isInViewport(el, VIEW_MARGIN) && isUncovered(el);
  if (ok) return;
  const smooth = smoothAllowed && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({
    block: tall ? "start" : "center",
    inline: "nearest",
    behavior: smooth ? "smooth" : "auto",
  });
  if (tall && !smooth) uncoverTop(el);
  else if (tall) setTimeout(() => uncoverTop(el), 700);
}

/**
 * Pages often load more content a moment after a step appears (tables, banners), pushing
 * the element out of view. For a few seconds, put it back, unless the visitor scrolls.
 */
function keepInViewWhilePageSettles(el: Element, signal: AbortSignal): void {
  let visitorScrolled = false;
  const mark = () => (visitorScrolled = true);
  const opts = { passive: true, signal } as AddEventListenerOptions;
  window.addEventListener("wheel", mark, opts);
  window.addEventListener("touchmove", mark, opts);
  window.addEventListener("keydown", mark, opts);
  for (const ms of [900, 2000, 3500]) {
    const t = setTimeout(() => {
      if (signal.aborted || visitorScrolled || !el.isConnected) return;
      bringIntoView(el, false);
    }, ms);
    signal.addEventListener("abort", () => clearTimeout(t), { once: true });
  }
}

/** After scrolling a tall element to the top, step back past a sticky header covering it. */
function uncoverTop(el: Element): void {
  if (typeof document.elementFromPoint !== "function" || isUncovered(el)) return;
  const r = el.getBoundingClientRect();
  let hit = document.elementFromPoint(r.left + r.width / 2, Math.max(r.top, 0) + 4);
  while (hit && hit !== document.body) {
    const pos = getComputedStyle(hit).position;
    if (pos === "fixed" || pos === "sticky") {
      const cover = hit.getBoundingClientRect().bottom - r.top + 12;
      if (cover > 0) window.scrollBy?.({ top: -cover, behavior: "auto" });
      return;
    }
    hit = hit.parentElement;
  }
}
