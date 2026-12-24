import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BUILDER_CLOSED_EVENT,
  BUILDER_OPEN_KEY,
  BUILDER_TOKEN_KEY,
  hasLiveToken,
  showLauncher,
} from "../src/builder-launch";
import { clearToken, redeemAndStore, storedToken } from "../src/builder/token";
import { safeStore } from "../src/storage";

const future = () => new Date(Date.now() + 86_400_000).toISOString();
const past = () => new Date(Date.now() - 1000).toISOString();

function redeemResponse(keepOn: boolean) {
  return {
    accessToken: "wpa_" + "a".repeat(43),
    expiresAt: future(),
    keepOn,
    mode: "BUILD",
    tourId: "t1",
    project: { id: "p", name: "P", publicKey: "pk_x" },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  document.documentElement.querySelectorAll("[data-ptour-launcher]").forEach((n) => n.remove());
});

describe("builder kept on in this browser", () => {
  it("stores a keep-on token in localStorage, a one-tab token in sessionStorage", async () => {
    const session = safeStore("session");
    const local = safeStore("local");
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify(redeemResponse(true)), { status: 201 }),
    );
    const kept = await redeemAndStore("https://api.test", "wpb_x", session, local);
    expect(kept.keepOn).toBe(true);
    expect(local.get(BUILDER_TOKEN_KEY)).not.toBeNull();
    expect(session.get(BUILDER_TOKEN_KEY)).toBeNull();
    expect(storedToken(session, local)?.token).toBe(kept.token);

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify(redeemResponse(false)), { status: 201 }),
    );
    await redeemAndStore("https://api.test", "wpb_y", session, local);
    // The new one-tab builder replaces the kept one.
    expect(session.get(BUILDER_TOKEN_KEY)).not.toBeNull();
    expect(local.get(BUILDER_TOKEN_KEY)).toBeNull();

    clearToken(session, local);
    expect(storedToken(session, local)).toBeNull();
  });

  it("forgets expired tokens", () => {
    const local = safeStore("local");
    local.set(BUILDER_TOKEN_KEY, JSON.stringify({ token: "x", expiresAt: past() }));
    expect(hasLiveToken(local)).toBe(false);
    expect(local.get(BUILDER_TOKEN_KEY)).toBeNull();
    local.set(BUILDER_TOKEN_KEY, JSON.stringify({ token: "x", expiresAt: future() }));
    expect(hasLiveToken(local)).toBe(true);
  });

  it("shows a launcher that opens the builder once and removes itself", () => {
    const open = vi.fn();
    showLauncher(open);
    const host = document.querySelector("[data-ptour-launcher]");
    const btn = host?.shadowRoot?.querySelector("button");
    expect(btn?.getAttribute("aria-label")).toBe("Open the Waypoint builder");
    btn!.click();
    expect(open).toHaveBeenCalledTimes(1);
    expect(document.querySelector("[data-ptour-launcher]")).toBeNull();
  });

  it("uses stable keys and event names the builder and the visitor script share", () => {
    expect(BUILDER_OPEN_KEY).toBe("builderOpen");
    expect(BUILDER_CLOSED_EVENT).toBe("ptour:builder-closed");
  });
});
