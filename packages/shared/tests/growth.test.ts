import { describe, expect, it } from "vitest";
import {
  abVariant,
  activeTourOrigins,
  csvCell,
  explainWebhookUrl,
  GOAL_EVENT_PATTERN,
  lift,
  settleTourSchedule,
  toCsv,
} from "../src/growth";

const NOW = new Date("2026-12-24T12:00:00Z");
const PAST = "2026-12-24T11:00:00Z";
const FUTURE = "2026-12-24T13:00:00Z";
const UAT = "https://uat.example.com";
const LIVE = "https://www.example.com";

describe("activeTourOrigins", () => {
  it("drops websites past their end time", () => {
    expect(activeTourOrigins([UAT, LIVE], { [UAT]: PAST, [LIVE]: FUTURE }, NOW)).toEqual([LIVE]);
  });
  it("keeps websites with no end time or a bad one", () => {
    expect(activeTourOrigins([UAT, LIVE], { [LIVE]: "nonsense" }, NOW)).toEqual([UAT, LIVE]);
    expect(activeTourOrigins([UAT], null, NOW)).toEqual([UAT]);
  });
});

describe("settleTourSchedule", () => {
  it("turns off a website whose end time passed", () => {
    const r = settleTourSchedule(
      { tourOrigins: [UAT, LIVE], until: { [UAT]: PAST } },
      [UAT, LIVE],
      false,
      undefined,
      NOW,
    );
    expect(r).toEqual({ tourOrigins: [LIVE], until: {} });
  });
  it("lets this update switch an ended website back on, clearing its end time", () => {
    const r = settleTourSchedule(
      { tourOrigins: [UAT], until: { [UAT]: PAST } },
      [UAT],
      true,
      undefined,
      NOW,
    );
    expect(r).toEqual({ tourOrigins: [UAT], until: {} });
  });
  it("keeps future end times only for websites that show tours", () => {
    const r = settleTourSchedule(
      { tourOrigins: [UAT], until: {} },
      [UAT],
      false,
      { [UAT]: FUTURE, [LIVE]: FUTURE },
      NOW,
    );
    expect(r).toEqual({ tourOrigins: [UAT], until: { [UAT]: FUTURE } });
  });
});

describe("explainWebhookUrl", () => {
  it("accepts Slack and Teams webhooks", () => {
    expect(explainWebhookUrl("https://hooks.slack.com/services/T/B/x")).toBeNull();
    expect(explainWebhookUrl("https://acme.webhook.office.com/webhookb2/abc")).toBeNull();
  });
  it.each([
    "http://hooks.slack.com/x",
    "https://127.0.0.1/hook",
    "https://[::1]/hook",
    "https://localhost/hook",
    "https://intranet/hook",
    "https://build.corp/hook",
    "https://user:pw@hooks.slack.com/x",
    "not a url",
  ])("rejects %s", (u) => {
    expect(explainWebhookUrl(u)).not.toBeNull();
  });
});

describe("csv", () => {
  it("neutralises formulas and quotes special characters", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("+1")).toBe("'+1");
    expect(csvCell("-2")).toBe("'-2");
    expect(csvCell("@x")).toBe("'@x");
    expect(csvCell('say "hi", ok')).toBe('"say ""hi"", ok"');
    expect(csvCell(null)).toBe("");
    expect(csvCell(42)).toBe("42");
  });
  it("builds rows with CRLF", () => {
    expect(toCsv(["a", "b"], [[1, "x,y"]])).toBe('a,b\r\n1,"x,y"\r\n');
  });
});

describe("abVariant", () => {
  it("is stable and roughly 50/50", () => {
    expect(abVariant("v1", "t1")).toBe(abVariant("v1", "t1"));
    let a = 0;
    for (let i = 0; i < 2000; i++) if (abVariant(`visitor-${i}`, "tour") === "A") a++;
    expect(a).toBeGreaterThan(900);
    expect(a).toBeLessThan(1100);
  });
});

describe("goals", () => {
  it("accepts data layer style names only", () => {
    expect(GOAL_EVENT_PATTERN.test("rfq_submitted")).toBe(true);
    expect(GOAL_EVENT_PATTERN.test("gtm.click")).toBe(true);
    expect(GOAL_EVENT_PATTERN.test("1bad")).toBe(false);
    expect(GOAL_EVENT_PATTERN.test("has space")).toBe(false);
  });
  it("computes lift only with enough visitors", () => {
    const base = { tourId: "t", goal: "g" };
    expect(
      lift({ ...base, finished: 4, finishedReached: 4, others: 10, othersReached: 1 }),
    ).toBeNull();
    expect(
      lift({ ...base, finished: 10, finishedReached: 5, others: 20, othersReached: 2 }),
    ).toBeCloseTo(5);
    expect(lift({ ...base, finished: 10, finishedReached: 3, others: 10, othersReached: 0 })).toBe(
      Infinity,
    );
    expect(
      lift({ ...base, finished: 10, finishedReached: 0, others: 10, othersReached: 0 }),
    ).toBeNull();
  });
});
