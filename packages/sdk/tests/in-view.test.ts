import { afterEach, describe, expect, it, vi } from "vitest";
import { isInViewport, isUncovered } from "../src/runtime/find-element";

const box = (top: number, height = 40) =>
  ({
    x: 100,
    y: top,
    top,
    left: 100,
    width: 120,
    height,
    right: 220,
    bottom: top + height,
    toJSON() {},
  }) as DOMRect;

afterEach(() => {
  vi.restoreAllMocks();
  document.body.textContent = "";
});

describe("is the element really visible", () => {
  it("needs room from the top and bottom edges when a margin is asked for", () => {
    const el = document.createElement("button");
    document.body.append(el);
    const h = window.innerHeight;
    el.getBoundingClientRect = () => box(h - 45);
    expect(isInViewport(el)).toBe(true); // touches the bottom but inside
    expect(isInViewport(el, 24)).toBe(false); // too close for the tip
    el.getBoundingClientRect = () => box(200);
    expect(isInViewport(el, 24)).toBe(true);
  });

  it("notices a sticky header sitting on top of the element", () => {
    const el = document.createElement("button");
    const header = document.createElement("header");
    document.body.append(header, el);
    el.getBoundingClientRect = () => box(50);
    (document as unknown as { elementFromPoint: unknown }).elementFromPoint = () => header;
    expect(isUncovered(el)).toBe(false);
    (document as unknown as { elementFromPoint: unknown }).elementFromPoint = () => el;
    expect(isUncovered(el)).toBe(true);
  });

  it("doesn't count the element's own children or the tour's own UI as covering it", () => {
    const el = document.createElement("button");
    const icon = document.createElement("span");
    el.append(icon);
    const host = document.createElement("div");
    host.setAttribute("data-ptour-host", "");
    document.body.append(el, host);
    el.getBoundingClientRect = () => box(50);
    (document as unknown as { elementFromPoint: unknown }).elementFromPoint = () => icon;
    expect(isUncovered(el)).toBe(true);
    (document as unknown as { elementFromPoint: unknown }).elementFromPoint = () => host;
    expect(isUncovered(el)).toBe(true);
  });
});
