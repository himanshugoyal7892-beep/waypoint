import type { PublicTourStep } from "@waypoint/shared/api-types";
import type { PublicTipTheme } from "@waypoint/shared/api-types";
import { DEFAULT_TIP, tipThemeVars } from "./theme";
import {
  arrow,
  autoPlacement,
  autoUpdate,
  computePosition,
  flip,
  offset,
  shift,
  type Placement,
} from "@floating-ui/dom";
import { keepAttached } from "./keep-attached";
import { isolateFromPage } from "./isolate";
import { STYLES } from "./styles";

export interface TooltipActions {
  onNext(): void;
  onBack(): void;
  onSkip(): void;
  /** The element the step points at was removed or collapsed (e.g. a drawer closed). */
  onTargetLost?(): void;
  /** "Was this helpful?" answered on the last step (1 = yes, -1 = no). */
  onFeedback?(value: 1 | -1): void;
}

export interface TooltipView {
  step: PublicTourStep;
  index: number;
  total: number;
  /** Ask "Was this helpful?" (last step only). */
  feedback?: boolean;
}

/** Words the tip shows itself (English, or Arabic on Arabic pages). */
export interface TipLabels {
  skip: string;
  back: string;
  next: string;
  finish: string;
  close: string;
  helpful: string;
  yes: string;
  no: string;
  of: string;
}
export const EN_LABELS: TipLabels = {
  skip: "Skip",
  back: "Back",
  next: "Next",
  finish: "Finish",
  close: "Close tour",
  helpful: "Was this helpful?",
  yes: "Yes",
  no: "No",
  of: "of",
};
export const AR_LABELS: TipLabels = {
  skip: "تخطي",
  back: "السابق",
  next: "التالي",
  finish: "إنهاء",
  close: "إغلاق الجولة",
  helpful: "هل كان هذا مفيدًا؟",
  yes: "نعم",
  no: "لا",
  of: "من",
};

const PLACEMENT: Record<string, Placement | null> = {
  TOP: "top",
  BOTTOM: "bottom",
  LEFT: "left",
  RIGHT: "right",
  AUTO: null,
};
const HIGHLIGHT_PADDING = 6;
let uid = 0;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  // Plain text only (approved decision 9). Content is never parsed as HTML.
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * Renders the overlay, highlight and tooltip inside a single shadow-DOM host attached to
 * <html>. Nothing else in the host page is modified. `destroy()` removes every node and
 * listener it created and restores focus.
 */
export class TourUI {
  private static readonly live = new Set<TourUI>();

  /** Destroys every live tooltip (used by tests and full teardown). */
  private static themeColor: string | null = null;

  private static tip: PublicTipTheme = DEFAULT_TIP;
  static labels: TipLabels = EN_LABELS;

  /** Brand colour and tip theme (from the project's settings). */
  static setTheme(color: string | null, tip?: PublicTipTheme | null) {
    TourUI.themeColor = color && /^#[0-9a-fA-F]{6}$/.test(color) ? color : null;
    if (tip) TourUI.tip = tip;
    for (const ui of TourUI.live) ui.applyTheme();
  }

  /** The project's brand colour, for the banner, help button and checklist. */
  static get brand(): string {
    return TourUI.themeColor ?? "#3b4fd8";
  }

  private appliedVars: string[] = [];

  private applyTheme() {
    for (const k of this.appliedVars) this.host.style.removeProperty(k);
    let siteFont: string | undefined;
    if (TourUI.tip.font === "SITE") {
      try {
        siteFont = getComputedStyle(document.body).fontFamily || undefined;
      } catch {
        /* no body yet */
      }
    }
    const vars = tipThemeVars(TourUI.tip, TourUI.themeColor, siteFont);
    for (const [k, v] of Object.entries(vars)) this.host.style.setProperty(k, v);
    this.appliedVars = Object.keys(vars);
  }

  static destroyAll() {
    for (const ui of Array.from(TourUI.live)) ui.destroy();
  }

  private readonly host: HTMLElement;
  private readonly root: ShadowRoot;
  private readonly highlight: HTMLDivElement;
  private tooltip: HTMLDivElement | null = null;
  private stopAutoUpdate: (() => void) | null = null;
  private shownBefore = false;
  private readonly previousFocus: Element | null;
  private readonly onKeyDown = (e: KeyboardEvent) => this.handleKey(e);
  private readonly release: () => void;

  constructor(private readonly actions: TooltipActions) {
    this.previousFocus = document.activeElement;
    this.host = document.createElement("div");
    this.host.setAttribute("data-ptour-host", "");
    this.root = this.host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = STYLES;
    this.highlight = el("div", "highlight");
    this.highlight.setAttribute("aria-hidden", "true");
    this.root.append(style, this.highlight);
    this.applyTheme();
    isolateFromPage(this.host);
    document.documentElement.appendChild(this.host);
    this.release = keepAttached(this.host);
    TourUI.live.add(this);
    window.addEventListener("keydown", this.onKeyDown, true);
  }

  /** The shadow root (exposed for tests). */
  get shadow(): ShadowRoot {
    return this.root;
  }

  show(target: Element, view: TooltipView) {
    this.stopAutoUpdate?.();
    this.tooltip?.remove();
    const { step, index, total } = view;
    const L = TourUI.labels;
    const isFirst = index === 0;
    const isLast = index === total - 1;
    const id = `ptour-${++uid}`;

    const tip = el("div", "tooltip");
    // Hidden until first placed, so it never flashes in the page corner.
    tip.style.visibility = "hidden";
    tip.setAttribute("role", "dialog");
    tip.setAttribute("aria-modal", "true");
    tip.tabIndex = -1;
    const arrowEl = el("div", "arrow");

    const header = el("div", "header");
    const title = el("h2", "title", step.title || `Step ${index + 1}`);
    title.id = `${id}-title`;
    title.dir = "auto"; // Arabic copy reads right-to-left
    tip.setAttribute("aria-labelledby", title.id);
    const close = el("button", "close", "×");
    close.type = "button";
    close.setAttribute("aria-label", L.close);
    close.addEventListener("click", () => this.actions.onSkip());
    header.append(title, close);
    tip.append(arrowEl, header);

    if (step.description) {
      const body = el("p", "body", step.description);
      body.id = `${id}-desc`;
      body.dir = "auto";
      tip.setAttribute("aria-describedby", body.id);
      tip.append(body);
    }

    const footer = el("div", "footer");
    const counter = el("span", "counter");
    counter.setAttribute("aria-live", "polite");
    const countText = el("span", "", `${index + 1} ${L.of} ${total}`);
    const progress = TourUI.tip.progress;
    if (progress === "DOTS" && total <= 12) {
      const dots = el("span", "counter");
      dots.setAttribute("aria-hidden", "true");
      for (let i = 0; i < total; i++)
        dots.append(el("span", i === index ? "dot on" : i < index ? "dot done" : "dot"));
      countText.className = "sr";
      counter.append(dots, countText);
    } else if (progress === "BAR") {
      const bar = el("span", "bar");
      bar.setAttribute("aria-hidden", "true");
      const fill = el("i");
      fill.style.width = `${Math.round(((index + 1) / total) * 100)}%`;
      bar.append(fill);
      countText.className = "sr";
      counter.append(bar, countText);
    } else {
      // A one-step tip (a hotspot) doesn't need "1 of 1".
      if (progress === "NONE" || total === 1) countText.className = "sr";
      counter.append(countText);
    }
    footer.append(counter);
    if (step.allowSkip && !isLast)
      footer.append(this.button(L.skip, "btn link", () => this.actions.onSkip()));
    const ownLabel = (label: string, fallback: string, english: string) =>
      label && label !== english ? label : fallback;
    if (!isFirst)
      footer.append(
        this.button(ownLabel(step.backButtonLabel, L.back, "Back"), "btn", () =>
          this.actions.onBack(),
        ),
      );
    const primary = this.button(
      isLast
        ? total === 1
          ? ownLabel(step.nextButtonLabel, L.finish, "Next")
          : L.finish
        : ownLabel(step.nextButtonLabel, L.next, "Next"),
      "btn primary",
      () => this.actions.onNext(),
    );
    if (isLast && view.feedback && this.actions.onFeedback) {
      const ask = el("div", "feedback");
      ask.append(el("span", "", L.helpful));
      const answer = (v: 1 | -1, text: string, icon: string) => {
        const b = this.button(`${icon} ${text}`, "btn", () => this.actions.onFeedback?.(v));
        b.setAttribute("aria-label", `${L.helpful} ${text}`);
        return b;
      };
      ask.append(answer(1, L.yes, "👍"), answer(-1, L.no, "👎"));
      tip.append(ask);
    }
    footer.append(primary);
    tip.append(footer);

    this.root.append(tip);
    this.tooltip = tip;

    const placement = PLACEMENT[step.placement] ?? null;
    const update = () => this.position(target, tip, arrowEl, placement);
    this.stopAutoUpdate = autoUpdate(target, tip, update, { animationFrame: false });
    // The first tip takes focus (keyboard users land on it). Later ones don't pull the visitor
    // out of a field they are typing in, for example a quote form the previous step opened.
    if (!this.shownBefore || !pageFieldFocused(this.host)) primary.focus({ preventScroll: true });
    this.shownBefore = true;
  }

  /** True when keyboard focus is on one of the tooltip's own controls. */
  private focusInTip(): boolean {
    const active = this.root.activeElement;
    return !!(active && this.tooltip?.contains(active));
  }

  private button(label: string, className: string, onClick: () => void) {
    const b = el("button", className, label);
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  }

  private position(
    target: Element,
    tip: HTMLElement,
    arrowEl: HTMLElement,
    placement: Placement | null,
  ) {
    const r = target.getBoundingClientRect();
    if (!target.isConnected || (r.width === 0 && r.height === 0)) {
      // Never leave a tip pointing at nothing in the corner: hide it and let the tour
      // wait for the element to come back.
      this.hide();
      this.actions.onTargetLost?.();
      return;
    }
    Object.assign(this.highlight.style, {
      top: `${r.top - HIGHLIGHT_PADDING}px`,
      left: `${r.left - HIGHLIGHT_PADDING}px`,
      width: `${r.width + HIGHLIGHT_PADDING * 2}px`,
      height: `${r.height + HIGHLIGHT_PADDING * 2}px`,
    });
    const middleware = [
      offset(12 + HIGHLIGHT_PADDING),
      // When neither the chosen side nor its opposite fits (a narrow window), try above
      // and below too, then keep the tip inside the window whatever happens.
      placement
        ? flip({ padding: 8, fallbackAxisSideDirection: "start" })
        : autoPlacement({ padding: 8 }),
      shift({ padding: 8, crossAxis: true }),
      arrow({ element: arrowEl }),
    ];
    // An element taller than the window (a long list): place the tip against the part
    // that is on screen, not against an edge that is scrolled away.
    const reference =
      r.height > window.innerHeight * 0.8
        ? {
            contextElement: target,
            getBoundingClientRect: () => {
              const b = target.getBoundingClientRect();
              const top = Math.max(b.top, 0);
              const bottom = Math.min(b.bottom, window.innerHeight);
              const height = Math.max(bottom - top, 0);
              return {
                x: b.left,
                y: top,
                top,
                left: b.left,
                right: b.right,
                bottom,
                width: b.width,
                height,
              };
            },
          }
        : target;
    void computePosition(reference, tip, {
      strategy: "fixed",
      placement: placement ?? "bottom",
      middleware,
    }).then(({ x, y, placement: final, middlewareData }) => {
      Object.assign(tip.style, { left: `${x}px`, top: `${y}px`, visibility: "" });
      const side = final.split("-")[0] as "top" | "bottom" | "left" | "right";
      const opposite = { top: "bottom", bottom: "top", left: "right", right: "left" }[side];
      const a = middlewareData.arrow;
      Object.assign(arrowEl.style, {
        left: a?.x != null ? `${a.x}px` : "",
        top: a?.y != null ? `${a.y}px` : "",
        right: "",
        bottom: "",
        [opposite]: "-6px",
      });
    });
  }

  /**
   * Keys while focus is on the tooltip: Escape closes, ← and → go back and on, Tab stays
   * inside. While the visitor works in the page itself (a form field, a drawer), every key
   * belongs to the page, so its own Escape and Tab keep working.
   */
  private handleKey(e: KeyboardEvent) {
    if (!this.tooltip) return;
    const inTip = this.focusInTip();
    if (e.key === "Escape") {
      if (!inTip && pageFieldFocused(this.host)) return;
      if (!inTip && document.activeElement && document.activeElement !== document.body) return;
      e.stopPropagation();
      this.actions.onSkip();
      return;
    }
    if (!inTip) return;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const back = e.key === "ArrowLeft";
      const rtl = getComputedStyle(this.tooltip).direction === "rtl";
      if (back !== rtl) this.actions.onBack();
      else this.actions.onNext();
      return;
    }
    if (e.key !== "Tab") return;
    const focusables = Array.from(this.tooltip.querySelectorAll<HTMLElement>("button"));
    if (!focusables.length) return;
    const active = this.root.activeElement as HTMLElement | null;
    const idx = active ? focusables.indexOf(active) : -1;
    const next = e.shiftKey
      ? idx <= 0
        ? focusables.length - 1
        : idx - 1
      : idx === focusables.length - 1 || idx === -1
        ? 0
        : idx + 1;
    e.preventDefault();
    focusables[next]!.focus({ preventScroll: true });
  }

  /** Hides the tooltip but keeps the host (used while waiting for the next element). */
  hide() {
    this.stopAutoUpdate?.();
    this.stopAutoUpdate = null;
    this.tooltip?.remove();
    this.tooltip = null;
    Object.assign(this.highlight.style, {
      width: "0px",
      height: "0px",
      top: "-9999px",
      left: "-9999px",
    });
  }

  destroy() {
    this.hide();
    window.removeEventListener("keydown", this.onKeyDown, true);
    this.release();
    TourUI.live.delete(this);
    this.host.remove();
    const prev = this.previousFocus as HTMLElement | null;
    if (prev && prev.isConnected && typeof prev.focus === "function")
      prev.focus({ preventScroll: true });
  }
}

/** Is the visitor typing in the page (an input, text area, select or editable area)? */
function pageFieldFocused(host: Element): boolean {
  const a = document.activeElement as HTMLElement | null;
  if (!a || a === document.body || a === host) return false;
  return (
    a.isContentEditable ||
    a instanceof HTMLInputElement ||
    a instanceof HTMLTextAreaElement ||
    a instanceof HTMLSelectElement
  );
}
