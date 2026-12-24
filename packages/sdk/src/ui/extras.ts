import { isolateFromPage } from "./isolate";
import { keepAttached } from "./keep-attached";
import { readableOn } from "./theme";
import { TourUI } from "./tooltip";

/**
 * On-page extras beside step-by-step tours: a banner, a hotspot dot, the "?" help button and
 * the onboarding checklist. Each lives in its own shadow root on <html>, with text set through
 * textContent only, and removes everything it created when destroyed.
 */

function mount(attr: string, css: string) {
  const host = document.createElement("div");
  host.setAttribute(attr, "");
  const root = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  const brand = TourUI.brand;
  style.textContent =
    `:host{all:initial}*{box-sizing:border-box;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}` +
    `:host{--b:${brand};--bf:${readableOn(brand)}}` +
    css;
  root.append(style);
  isolateFromPage(host);
  document.documentElement.appendChild(host);
  const release = keepAttached(host);
  return {
    root,
    destroy() {
      release();
      host.remove();
    },
  };
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

/** A banner across the top of the page: title, text, a button (link or close) and ×. */
export function showBanner(opts: {
  title: string;
  text: string;
  button: string;
  link: string;
  onAction(): void;
  onClose(): void;
}) {
  const m = mount(
    "data-ptour-banner",
    `.bar{position:fixed;left:0;right:0;top:0;z-index:2147483645;display:flex;align-items:center;gap:14px;
      padding:10px 16px;background:var(--b);color:var(--bf);box-shadow:0 2px 12px rgba(0,0,0,.18);
      animation:in .25s ease-out}
     .t{font-weight:700;font-size:14px}.x{font-size:14px;opacity:.92;flex:1;min-width:0}
     .go{border:0;border-radius:8px;padding:7px 14px;font:600 13px system-ui;cursor:pointer;
      background:var(--bf);color:var(--b)}
     .close{border:0;background:transparent;color:inherit;font-size:20px;line-height:1;cursor:pointer;padding:2px 6px;opacity:.85}
     .go:focus-visible,.close:focus-visible{outline:2px solid var(--bf);outline-offset:2px}
     @keyframes in{from{transform:translateY(-100%)}}
     @media (prefers-reduced-motion:reduce){.bar{animation:none}}
     @media (max-width:640px){.bar{flex-wrap:wrap}.x{flex-basis:100%;order:3}}`,
  );
  const bar = el("div", "bar");
  bar.setAttribute("role", "region");
  bar.setAttribute("aria-label", opts.title || "Announcement");
  const title = el("span", "t", opts.title);
  title.dir = "auto";
  const text = el("span", "x", opts.text);
  text.dir = "auto";
  const go = el("button", "go", opts.button);
  go.type = "button";
  go.addEventListener("click", () => {
    opts.onAction();
    if (opts.link) {
      try {
        const u = new URL(opts.link, location.href);
        if (u.protocol === "https:" || u.origin === location.origin) location.assign(u.href);
      } catch {
        /* bad link: just close */
      }
    }
  });
  const close = el("button", "close", "×");
  close.type = "button";
  close.setAttribute("aria-label", "Close");
  close.addEventListener("click", () => opts.onClose());
  bar.append(title, text, go, close);
  m.root.append(bar);
  return m;
}

/** A pulsing dot on an element. Clicking it calls onOpen (which shows the tip). */
export function showHotspot(target: Element, label: string, onOpen: () => void) {
  const m = mount(
    "data-ptour-hotspot",
    `.dot{position:fixed;z-index:2147483645;width:18px;height:18px;margin:-9px 0 0 -9px;border:0;padding:0;
      border-radius:50%;background:var(--b);cursor:pointer;box-shadow:0 0 0 0 var(--b);animation:p 1.8s infinite}
     .dot:focus-visible{outline:3px solid var(--b);outline-offset:3px}
     @keyframes p{0%{box-shadow:0 0 0 0 color-mix(in srgb,var(--b) 60%,transparent)}
       70%{box-shadow:0 0 0 14px transparent}100%{box-shadow:0 0 0 0 transparent}}
     @media (prefers-reduced-motion:reduce){.dot{animation:none}}`,
  );
  const dot = el("button", "dot");
  dot.type = "button";
  dot.setAttribute("aria-label", label || "Show tip");
  const place = () => {
    const r = target.getBoundingClientRect();
    dot.style.left = `${Math.round(r.right - 4)}px`;
    dot.style.top = `${Math.round(r.top + 4)}px`;
    dot.style.display = r.width || r.height ? "block" : "none";
  };
  place();
  const timer = setInterval(place, 400);
  window.addEventListener("scroll", place, { passive: true, capture: true });
  window.addEventListener("resize", place, { passive: true });
  dot.addEventListener("click", () => onOpen());
  m.root.append(dot);
  return {
    destroy() {
      clearInterval(timer);
      window.removeEventListener("scroll", place, { capture: true });
      window.removeEventListener("resize", place);
      m.destroy();
    },
  };
}

const PANEL_CSS = `.btn{position:fixed;left:16px;z-index:2147483644;display:flex;align-items:center;gap:6px;border:0;
    border-radius:999px;padding:9px 13px;background:var(--b);color:var(--bf);font:600 13px system-ui;cursor:pointer;
    box-shadow:0 4px 14px rgba(0,0,0,.22)}
   .btn:focus-visible{outline:3px solid #fff;outline-offset:2px;box-shadow:0 0 0 6px var(--b)}
   .panel{position:fixed;left:16px;z-index:2147483644;width:min(300px,calc(100vw - 32px));max-height:60vh;overflow:auto;
    background:#fff;color:#1b1f3b;border-radius:14px;box-shadow:0 12px 40px rgba(0,0,0,.25);padding:12px}
   .h{display:flex;align-items:center;justify-content:space-between;margin:2px 4px 8px;font-weight:700;font-size:14px}
   .x{border:0;background:transparent;font-size:18px;cursor:pointer;color:#5b6084}
   .item{display:flex;align-items:center;gap:10px;width:100%;text-align:left;border:0;background:transparent;
    padding:9px 8px;border-radius:9px;font:14px system-ui;color:inherit;cursor:pointer}
   button.item:hover,button.item:focus-visible{background:#f1f2f9;outline:none}
   .ic{flex:none;width:20px;height:20px;border-radius:50%;display:flex;align-items:center;justify-content:center;
    font-size:12px;border:2px solid #c9cceb;color:#fff}
   .done .ic{background:#1d9a5b;border-color:#1d9a5b}.done .lbl{color:#5b6084;text-decoration:line-through}
   .meter{height:6px;border-radius:99px;background:#eef0f8;margin:0 6px 8px;overflow:hidden}
   .meter i{display:block;height:100%;background:var(--b)}
   .empty{padding:8px;color:#5b6084;font-size:13px}`;

/** The "?" button listing this page's tours; any of them can be replayed. */
export class HelpButton {
  private m: ReturnType<typeof mount> | null = null;
  private open = false;
  private tours: { id: string; name: string }[] = [];

  constructor(
    private readonly onStart: (tourId: string) => void,
    private readonly bottom = 150,
    private readonly heading = "Guides for this page",
  ) {}

  update(tours: { id: string; name: string }[], enabled: boolean) {
    this.tours = tours;
    if (!enabled || !tours.length) return this.destroy();
    if (!this.m) {
      this.m = mount("data-ptour-help", PANEL_CSS);
    }
    this.render();
  }

  private render() {
    const m = this.m;
    if (!m) return;
    for (const n of Array.from(m.root.childNodes)) if (n.nodeName !== "STYLE") n.remove();
    const btn = el("button", "btn", "? Help");
    btn.type = "button";
    btn.style.bottom = `${this.bottom}px`;
    btn.setAttribute("aria-expanded", String(this.open));
    btn.addEventListener("click", () => {
      this.open = !this.open;
      this.render();
    });
    m.root.append(btn);
    if (!this.open) return;
    const panel = el("div", "panel");
    panel.style.bottom = `${this.bottom + 46}px`;
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", this.heading);
    const h = el("div", "h", this.heading);
    const x = el("button", "x", "×");
    x.type = "button";
    x.setAttribute("aria-label", "Close");
    x.addEventListener("click", () => {
      this.open = false;
      this.render();
    });
    h.append(x);
    panel.append(h);
    for (const t of this.tours) {
      const item = el("button", "item");
      item.type = "button";
      const ic = el("span", "ic", "▶");
      ic.style.background = "var(--b)";
      ic.style.borderColor = "var(--b)";
      ic.style.fontSize = "8px";
      const lbl = el("span", "lbl", t.name);
      lbl.dir = "auto";
      item.append(ic, lbl);
      item.addEventListener("click", () => {
        this.open = false;
        this.render();
        this.onStart(t.id);
      });
      panel.append(item);
    }
    m.root.append(panel);
  }

  destroy() {
    this.m?.destroy();
    this.m = null;
    this.open = false;
  }
}

/** The onboarding checklist: a pill with progress that opens the list of items. */
export class ChecklistWidget {
  private m: ReturnType<typeof mount> | null = null;
  private open = false;
  private data: { title: string; items: { label: string; done: boolean }[] } | null = null;

  constructor(private readonly bottom = 204) {}

  update(data: { title: string; items: { label: string; done: boolean }[] } | null) {
    this.data = data;
    if (!data || !data.items.length || data.items.every((i) => i.done)) return this.destroy();
    this.m ??= mount("data-ptour-checklist", PANEL_CSS);
    this.render();
  }

  private render() {
    const m = this.m;
    const d = this.data;
    if (!m || !d) return;
    for (const n of Array.from(m.root.childNodes)) if (n.nodeName !== "STYLE") n.remove();
    const done = d.items.filter((i) => i.done).length;
    const btn = el("button", "btn", `${d.title} · ${done}/${d.items.length}`);
    btn.type = "button";
    btn.style.bottom = `${this.bottom}px`;
    btn.setAttribute("aria-expanded", String(this.open));
    btn.addEventListener("click", () => {
      this.open = !this.open;
      this.render();
    });
    m.root.append(btn);
    if (!this.open) return;
    const panel = el("div", "panel");
    panel.style.bottom = `${this.bottom + 46}px`;
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", d.title);
    const h = el("div", "h", d.title);
    const x = el("button", "x", "×");
    x.type = "button";
    x.setAttribute("aria-label", "Close");
    x.addEventListener("click", () => {
      this.open = false;
      this.render();
    });
    h.append(x);
    const meter = el("div", "meter");
    const fill = el("i");
    fill.style.width = `${Math.round((done / d.items.length) * 100)}%`;
    meter.append(fill);
    panel.append(h, meter);
    for (const it of d.items) {
      const row = el("div", it.done ? "item done" : "item");
      const ic = el("span", "ic", it.done ? "✓" : "");
      const lbl = el("span", "lbl", it.label);
      lbl.dir = "auto";
      row.append(ic, lbl);
      panel.append(row);
    }
    m.root.append(panel);
  }

  destroy() {
    this.m?.destroy();
    this.m = null;
    this.open = false;
  }
}
