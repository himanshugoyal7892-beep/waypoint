import { readJson, type KeyValueStore } from "./storage";
import { keepAttached } from "./ui/keep-attached";

/**
 * What the visitor script needs to know about the builder without loading the builder bundle:
 * is a builder token kept in this browser, and was the builder open before this page loaded.
 *
 * - Key "builder" holds the token: in sessionStorage for a one-tab builder, in localStorage
 *   when the dashboard's "Keep the builder on in this browser" was on (up to 30 days).
 * - Key "builderOpen" (sessionStorage) remembers that the panel was open, so a reload or a
 *   full page change in this tab reopens it.
 */
export const BUILDER_TOKEN_KEY = "builder";
export const BUILDER_OPEN_KEY = "builderOpen";
/** Fired on window by the builder when its panel closes or is switched off. */
export const BUILDER_CLOSED_EVENT = "ptour:builder-closed";

interface StoredToken {
  expiresAt?: string;
}

export function hasLiveToken(store: KeyValueStore): boolean {
  const t = readJson<StoredToken>(store, BUILDER_TOKEN_KEY);
  if (!t) return false;
  if (!t.expiresAt || new Date(t.expiresAt).getTime() <= Date.now()) {
    store.remove(BUILDER_TOKEN_KEY);
    return false;
  }
  return true;
}

/**
 * A small "Waypoint builder" button for the browser where the builder is kept on. Visitors
 * never see it: it only appears when this browser holds a builder token for the site.
 */
export function showLauncher(onOpen: () => void): () => void {
  const host = document.createElement("div");
  host.setAttribute("data-ptour-launcher", "");
  const root = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = `
    button{position:fixed;left:16px;bottom:96px;z-index:2147483646;display:flex;align-items:center;
      gap:6px;padding:8px 12px 8px 10px;border:0;border-radius:999px;background:#3b4fd8;color:#fff;
      font:600 13px/1 system-ui,-apple-system,"Segoe UI",sans-serif;cursor:pointer;
      box-shadow:0 4px 14px rgba(20,24,60,.3)}
    button:hover{background:#2f40b8}
    button:focus-visible{outline:3px solid #fff;outline-offset:2px;box-shadow:0 0 0 6px #3b4fd8}
    svg{width:15px;height:15px}`;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.title = "Open the Waypoint builder (only you see this button)";
  btn.setAttribute("aria-label", "Open the Waypoint builder");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", "M9 3v3M3 9h3M5 5l2 2M13 13l7 3-3 1-1 3-3-7z");
  svg.append(path);
  btn.append(svg, document.createTextNode("Builder"));
  let release = () => {};
  const remove = () => {
    release();
    host.remove();
  };
  btn.addEventListener("click", () => {
    remove();
    onOpen();
  });
  root.append(style, btn);
  document.documentElement.appendChild(host);
  // Sites that re-render while starting up can remove it: put it back (limited retries).
  release = keepAttached(host);
  return remove;
}
