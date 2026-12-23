import { describe, expect, it } from "vitest";
import { isolateFromPage } from "../src/ui/isolate";

describe("tip isolation from the page", () => {
  it("stops presses and focus inside the tip from reaching document listeners", () => {
    const host = document.createElement("div");
    const button = document.createElement("button");
    host.appendChild(button);
    isolateFromPage(host);
    document.body.appendChild(host);

    const seen: string[] = [];
    const types = ["pointerdown", "mousedown", "touchstart", "focusin", "focusout"];
    const listener = (e: Event) => seen.push(e.type);
    for (const t of types) document.addEventListener(t, listener);

    for (const t of types) button.dispatchEvent(new Event(t, { bubbles: true, cancelable: true }));
    expect(seen).toEqual([]);

    for (const t of types) document.removeEventListener(t, listener);
    host.remove();
  });

  it("still lets clicks inside the tip work, and keeps focus put on mousedown", () => {
    const host = document.createElement("div");
    const button = document.createElement("button");
    host.appendChild(button);
    isolateFromPage(host);
    document.body.appendChild(host);

    let clicked = 0;
    button.addEventListener("click", () => clicked++);
    button.click();
    expect(clicked).toBe(1);

    const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    button.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    host.remove();
  });

  it("leaves clicks elsewhere on the page alone", () => {
    const outside = document.createElement("div");
    document.body.appendChild(outside);
    let seen = 0;
    const listener = () => seen++;
    document.addEventListener("pointerdown", listener);
    outside.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(seen).toBe(1);
    document.removeEventListener("pointerdown", listener);
    outside.remove();
  });
});
