// Real-browser check of tip placement on awkward pages, using the built dist/product-tour.js.
// Recreates what the UAT audit (24 Dec 2026) found: a drawer that closes on outside clicks,
// a sticky header covering the target, content loading late and pushing the target off
// screen, a list taller than the window, a narrow window, and a target that disappears.
// No server needed: pages, script and tours API are all served by Playwright routes.
// Usage: node tests/browser/layout-check.mjs   (CHROME=/path/to/chrome to override)
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const ORIGIN = "http://shop.test";
const SDK = readFileSync(
  fileURLToPath(new URL("../../dist/product-tour.js", import.meta.url)),
  "utf8",
);
const BUILDER = readFileSync(
  fileURLToPath(new URL("../../dist/product-tour-builder.js", import.meta.url)),
  "utf8",
);
const results = [];
const check = (name, ok, extra = "") => {
  results.push(ok);
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${extra ? ` — ${extra}` : ""}`);
};

const step = (n, sel, over = {}) => ({
  id: `s${n}`,
  stepOrder: n,
  title: `Step ${n}`,
  description: `Body ${n}`,
  cssSelector: sel,
  pageUrl: "/*",
  placement: "BOTTOM",
  nextButtonLabel: "Next",
  backButtonLabel: "Back",
  allowSkip: true,
  ...over,
});
const TOURS = {
  "/drawer": [
    step(1, "#open", { advanceOnClick: true }),
    step(2, "#drawer #qty", { placement: "LEFT" }),
    step(3, "#drawer #comment", { placement: "LEFT" }),
  ],
  "/sticky": [step(1, "#target")],
  "/shift": [step(1, "#target")],
  "/tall": [step(1, "#list")],
  "/narrow": [
    step(1, "#field", {
      placement: "RIGHT",
      description:
        "Type the email address or mobile number you registered with, then press Continue to get your sign-in code.",
    }),
  ],
  "/vanish": [step(1, "#a"), step(2, "#b"), step(3, "#c")],
  "/launcher": [],
};

const PAGES = {
  "/drawer": `<button id="open" style="margin:200px">Request quote</button>
    <script>
      document.getElementById('open').onclick = () => {
        const d = document.createElement('div'); d.id = 'drawer';
        d.style.cssText = 'position:fixed;right:0;top:0;width:420px;height:100%;background:#eee;padding:80px 20px';
        d.innerHTML = '<input id="qty" placeholder="qty"><br><br><textarea id="comment"></textarea>';
        document.body.append(d);
        // Like Radix / Medusa UI: a press outside the drawer closes it.
        setTimeout(() => document.addEventListener('pointerdown', function close(e) {
          if (!d.contains(e.target)) { d.remove(); document.removeEventListener('pointerdown', close); window.drawerClosed = true; }
        }), 0);
      };
    </script>`,
  "/sticky": `<header style="position:fixed;top:0;left:0;right:0;height:200px;background:#222;z-index:10"></header>
    <div style="height:900px"></div><button id="target">Deals</button><div style="height:2000px"></div>
    <script>window.scrollTo(0, 900 - 100);</script>`,
  "/shift": `<div id="top"></div><div style="height:calc(100vh - 70px)"></div><button id="target">Search a document</button><div style="height:1500px"></div>
    <script>setTimeout(() => { document.getElementById('top').style.height = '300px'; }, 1500);</script>`,
  "/tall": `<header style="position:sticky;top:0;height:150px;background:#222;z-index:10"></header><div style="height:300px"></div>
    <div id="list" style="height:3000px;background:linear-gradient(#ddd,#999)">Quote list</div><div style="height:500px"></div>`,
  "/narrow": `<div style="padding:100px 0 0 200px"><input id="field" style="width:640px;height:50px" placeholder="Email or mobile"></div>`,
  "/vanish": `<button id="a" style="margin:100px">A</button><button id="b">B</button><button id="c">C</button>`,
  "/launcher": `<h1>Shop</h1>`,
};

const html = (path) => `<!doctype html><html><head><meta charset="utf-8"><title>t</title>
  <style>body{margin:0;font:14px sans-serif}</style>
  <script>window.ProductTourConfig = { projectId: "pk_layoutTest00000000000000", apiBase: "${ORIGIN}" };</script>
  <script src="${ORIGIN}/sdk/product-tour.js" defer></script></head><body>${PAGES[path]}</body></html>`;

const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? "/usr/bin/google-chrome",
});

async function open(path, viewport = { width: 1280, height: 720 }, init) {
  const ctx = await browser.newContext({ viewport });
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  await page.route(`${ORIGIN}/**`, (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/sdk/product-tour.js")
      return route.fulfill({ contentType: "application/javascript", body: SDK });
    if (url.pathname === "/sdk/product-tour-builder.js")
      return route.fulfill({ contentType: "application/javascript", body: BUILDER });
    if (url.pathname === "/api/builder/v1/session")
      return route.fulfill({
        contentType: "application/json",
        headers: { "access-control-allow-origin": "*" },
        body: JSON.stringify({
          project: { id: "p", name: "Shop", publicKey: "pk_layoutTest00000000000000" },
          tours: [],
          mode: "BUILD",
          tourId: null,
          expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        }),
      });
    if (url.pathname.includes("/tours")) {
      const p = url.searchParams.get("path");
      const tours = TOURS[p]
        ? [
            {
              id: `t${p.slice(1)}`,
              version: 1,
              name: p,
              triggerType: "AUTO",
              frequency: "ALWAYS",
              startUrl: p,
              waitMs: 3000,
              steps: TOURS[p],
            },
          ]
        : [];
      return route.fulfill({
        contentType: "application/json",
        headers: { "access-control-allow-origin": "*" },
        body: JSON.stringify({ tours, identity: null, settings: {} }),
      });
    }
    if (url.pathname.startsWith("/api/"))
      return route.fulfill({
        status: 204,
        headers: { "access-control-allow-origin": "*" },
        body: "",
      });
    return route.fulfill({ contentType: "text/html", body: html(url.pathname) });
  });
  await page.goto(`${ORIGIN}${path}`);
  return { page, ctx };
}

const state = (page, sel) =>
  page.evaluate((sel) => {
    const host = document.querySelector("[data-ptour-host]");
    const sr = host?.shadowRoot;
    const tip = sr?.querySelector(".tooltip");
    const t = tip?.getBoundingClientRect();
    const el = sel ? document.querySelector(sel) : null;
    const r = el?.getBoundingClientRect();
    let covered = null;
    if (r) {
      if (host) host.style.pointerEvents = "none";
      const hit = document.elementFromPoint(
        r.left + r.width / 2,
        r.top + Math.min(r.height / 2, 24),
      );
      if (host) host.style.pointerEvents = "";
      covered = !(hit === el || el.contains(hit));
    }
    return {
      counter: sr?.querySelector(".counter")?.textContent ?? null,
      tip: t ? { x: t.left, y: t.top, r: t.right, b: t.bottom } : null,
      el: r ? { top: r.top, bottom: r.bottom } : null,
      covered,
      vw: innerWidth,
      vh: innerHeight,
      drawerClosed: !!window.drawerClosed,
    };
  }, sel);
const tipInWindow = (s) =>
  !!s.tip && s.tip.x >= 0 && s.tip.y >= 0 && s.tip.r <= s.vw && s.tip.b <= s.vh;
const nextBox = (page) =>
  page.evaluate(() => {
    const b = document
      .querySelector("[data-ptour-host]")
      .shadowRoot.querySelector(".btn.primary")
      .getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  });

/* 1. Drawer: real mouse clicks on Next must not close the site's drawer. */
{
  const { page, ctx } = await open("/drawer");
  await page.waitForFunction(() =>
    document.querySelector("[data-ptour-host]")?.shadowRoot?.querySelector(".tooltip"),
  );
  await page.click("#open");
  await page.waitForTimeout(800);
  let s = await state(page, "#drawer #qty");
  check(
    "drawer: clicking the highlighted button moves on to the form",
    s.counter?.startsWith("2 of 3"),
    s.counter,
  );
  const nb = await nextBox(page);
  await page.mouse.click(nb.x, nb.y);
  await page.waitForTimeout(800);
  s = await state(page, "#drawer #comment");
  check("drawer: Next (a real click) keeps the drawer open", !s.drawerClosed);
  check(
    "drawer: Next goes to step 3, next to the comment box",
    s.counter?.startsWith("3 of 3") && tipInWindow(s),
    s.counter,
  );
  await ctx.close();
}

/* 2. Sticky header covering the target. */
{
  const { page, ctx } = await open("/sticky");
  await page.waitForFunction(() =>
    document.querySelector("[data-ptour-host]")?.shadowRoot?.querySelector(".tooltip"),
  );
  await page.waitForTimeout(1200);
  const s = await state(page, "#target");
  check(
    "sticky header: the target is scrolled out from under it",
    s.covered === false,
    JSON.stringify(s.el),
  );
  check("sticky header: the tip is inside the window", tipInWindow(s));
  await ctx.close();
}

/* 3. Content loads late and pushes the target down. */
{
  const { page, ctx } = await open("/shift");
  await page.waitForFunction(() =>
    document.querySelector("[data-ptour-host]")?.shadowRoot?.querySelector(".tooltip"),
  );
  await page.waitForTimeout(4500);
  const s = await state(page, "#target");
  check(
    "late content: the target is back in view after the page settles",
    s.el && s.el.top >= 0 && s.el.bottom <= s.vh,
    JSON.stringify(s.el),
  );
  check("late content: the tip is inside the window", tipInWindow(s), JSON.stringify(s.tip));
  await ctx.close();
}

/* 4. A list taller than the window. */
{
  const { page, ctx } = await open("/tall");
  await page.waitForFunction(() =>
    document.querySelector("[data-ptour-host]")?.shadowRoot?.querySelector(".tooltip"),
  );
  await page.waitForTimeout(1500);
  const s = await state(page, "#list");
  check("tall list: the tip is inside the window", tipInWindow(s), JSON.stringify(s.tip));
  check(
    "tall list: the list's top is on screen and not under the header",
    s.el.top >= 0 && s.el.top < s.vh / 2 && s.covered === false,
    JSON.stringify(s.el),
  );
  await ctx.close();
}

/* 5. Narrow window: no room on the right or the left. */
{
  const { page, ctx } = await open("/narrow", { width: 1024, height: 768 });
  await page.waitForFunction(() =>
    document.querySelector("[data-ptour-host]")?.shadowRoot?.querySelector(".tooltip"),
  );
  await page.waitForTimeout(800);
  const s = await state(page, "#field");
  check("narrow window: the tip stays inside the window", tipInWindow(s), JSON.stringify(s.tip));
  await ctx.close();
}

/* 6. The target disappears while its step is showing, then comes back. */
{
  const { page, ctx } = await open("/vanish");
  await page.waitForFunction(() =>
    document.querySelector("[data-ptour-host]")?.shadowRoot?.querySelector(".tooltip"),
  );
  const nb = await nextBox(page);
  await page.mouse.click(nb.x, nb.y);
  await page.waitForTimeout(600);
  await page.evaluate(() => document.getElementById("b").remove());
  await page.waitForTimeout(600);
  let s = await state(page, null);
  check("vanishing target: no tip left in the corner", s.tip === null, JSON.stringify(s.tip));
  await page.evaluate(() => {
    const b = document.createElement("button");
    b.id = "b";
    b.textContent = "B";
    document.getElementById("a").after(b);
  });
  await page.waitForTimeout(800);
  s = await state(page, "#b");
  check(
    "vanishing target: the step comes back when the element returns",
    s.counter?.startsWith("2 of 3") && tipInWindow(s),
    s.counter,
  );
  await ctx.close();
}

/* 7. Builder kept on in this browser: launcher, reopen after reload, back after closing. */
{
  const noToken = await open("/launcher");
  await noToken.page.waitForTimeout(1200);
  check(
    "launcher: hidden for visitors without a builder token",
    (await noToken.page.locator("[data-ptour-launcher]").count()) === 0,
  );
  await noToken.ctx.close();

  const token = JSON.stringify({
    token: "wpa_" + "a".repeat(43),
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    mode: "BUILD",
    tourId: null,
    keepOn: true,
  });
  const { page, ctx } = await open(
    "/launcher",
    undefined,
    `if (!sessionStorage.getItem("seeded")) { localStorage.setItem("ptour:builder", ${JSON.stringify(token)}); sessionStorage.setItem("seeded", "1"); }`,
  );
  await page.waitForSelector("[data-ptour-launcher]", { state: "attached", timeout: 5000 });
  check("launcher: shown when the builder is kept on in this browser", true);
  await page.locator("[data-ptour-launcher] button").click();
  await page.waitForSelector("[data-ptour-builder]", { state: "attached", timeout: 5000 });
  const panelText = await page.evaluate(
    () => document.querySelector("[data-ptour-builder]").shadowRoot.textContent,
  );
  check("launcher: opens the builder, signed in", /On in this browser until/.test(panelText));
  await page.reload();
  await page.waitForSelector("[data-ptour-builder]", { state: "attached", timeout: 5000 });
  check("launcher: the builder reopens by itself after a reload", true);
  await page.evaluate(() =>
    document
      .querySelector("[data-ptour-builder]")
      .shadowRoot.querySelector('[aria-label="Close builder"]')
      .click(),
  );
  await page.waitForSelector("[data-ptour-launcher]", { state: "attached", timeout: 5000 });
  check("launcher: comes back when the builder is closed", true);
  await page.reload();
  await page.waitForTimeout(1500);
  check(
    "launcher: after closing, a reload shows the site with the launcher, not the builder",
    (await page.locator("[data-ptour-builder]").count()) === 0 &&
      (await page.locator("[data-ptour-launcher]").count()) === 1,
  );
  await ctx.close();
}

await browser.close();
const failed = results.filter((r) => !r).length;
console.log(failed ? `\n${failed} FAILED` : `\nAll ${results.length} checks passed.`);
process.exit(failed ? 1 : 0);
