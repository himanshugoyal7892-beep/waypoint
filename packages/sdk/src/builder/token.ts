import { PRODUCT } from "@waypoint/shared/product-config";
import type { KeyValueStore } from "../storage";
import { readJson } from "../storage";
import { redeemPass } from "./api";

export interface StoredBuilderToken {
  token: string;
  expiresAt: string;
  mode: "BUILD" | "PREVIEW";
  tourId: string | null;
  /** Kept in localStorage: the builder stays on in this browser, not just this tab. */
  keepOn?: boolean;
}

const PASS = /wpb_[A-Za-z0-9_-]{43}/;

/** Extracts a builder pass from a pasted code or a full launch link. */
export function extractPass(input: string): string | null {
  const m = PASS.exec(input.trim());
  return m ? m[0] : null;
}

/**
 * Reads the pass from the URL fragment (approved decision 14) and immediately removes it from
 * the address bar, keeping the page's own history state intact.
 */
export function takePassFromUrl(): string | null {
  if (!location.hash) return null;
  const params = new URLSearchParams(location.hash.slice(1));
  const pass = params.get(PRODUCT.sdk.builderPassHashParam);
  if (!pass) return null;
  params.delete(PRODUCT.sdk.builderPassHashParam);
  params.delete("tour");
  const rest = params.toString();
  history.replaceState(
    history.state,
    "",
    `${location.pathname}${location.search}${rest ? `#${rest}` : ""}`,
  );
  return extractPass(pass);
}

export interface AiRequest {
  goal: string;
  steps: number;
}

/**
 * "Draft with AI" launch from the dashboard adds `ai=1&goal=…&steps=…` to the fragment. Reads
 * and removes them, so the builder can start drafting straight away.
 */
export function takeAiRequestFromUrl(): AiRequest | null {
  if (!location.hash) return null;
  const params = new URLSearchParams(location.hash.slice(1));
  if (params.get("ai") !== "1") return null;
  const req = {
    goal: (params.get("goal") ?? "").slice(0, 300),
    steps: Math.min(10, Math.max(3, Number(params.get("steps")) || 6)),
  };
  for (const k of ["ai", "goal", "steps"]) params.delete(k);
  const rest = params.toString();
  history.replaceState(
    history.state,
    "",
    `${location.pathname}${location.search}${rest ? `#${rest}` : ""}`,
  );
  return req;
}

/** The builder token for this tab, or the one kept in this browser. */
export function storedToken(
  session: KeyValueStore,
  local?: KeyValueStore,
): StoredBuilderToken | null {
  for (const store of local ? [session, local] : [session]) {
    const t = readJson<StoredBuilderToken>(store, "builder");
    if (t && new Date(t.expiresAt).getTime() > Date.now()) return t;
    if (t) store.remove("builder");
  }
  return null;
}

export function clearToken(session: KeyValueStore, local?: KeyValueStore): void {
  session.remove("builder");
  local?.remove("builder");
}

export async function redeemAndStore(
  apiBase: string,
  pass: string,
  session: KeyValueStore,
  local?: KeyValueStore,
): Promise<StoredBuilderToken> {
  const r = await redeemPass(apiBase, pass);
  const keepOn = r.keepOn === true && !!local;
  const stored: StoredBuilderToken = {
    token: r.accessToken,
    expiresAt: r.expiresAt,
    mode: r.mode,
    tourId: r.tourId,
    keepOn,
  };
  // A new builder replaces any older one, in either place.
  clearToken(session, local);
  (keepOn ? local! : session).set("builder", JSON.stringify(stored));
  return stored;
}
