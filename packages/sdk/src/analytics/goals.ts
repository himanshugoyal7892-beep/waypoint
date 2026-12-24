import { randomId } from "../ids";

type DataLayerEntry = Record<string, unknown> & { event?: unknown };
type DataLayer = DataLayerEntry[] & { push(...items: DataLayerEntry[]): number };

/**
 * Watches the site's data layer for goal events (names chosen in the project, such as
 * add_to_quote or purchase) and reports that they happened. Only the event's name is sent,
 * never its data (no products, prices, emails or ids from the page).
 */
export class GoalWatcher {
  private goals = new Set<string>();
  private readonly seen = new WeakSet<object>();
  private installed = false;
  private queue: { clientEventId: string; name: string; timestamp: number }[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly endpoint: string,
    private readonly projectKey: string,
    private readonly ids: () => { visitorId: string; sessionId: string; visitorKey?: string },
    private readonly onGoal?: (name: string) => void,
  ) {}

  setGoals(names: readonly string[] | undefined) {
    this.goals = new Set(names ?? []);
    if (this.goals.size && !this.installed) this.install();
    else if (this.goals.size) this.scan();
  }

  private install() {
    this.installed = true;
    const w = window as unknown as { dataLayer?: DataLayer };
    const dl = (w.dataLayer ??= [] as unknown as DataLayer);
    this.scan();
    const original = dl.push.bind(dl);
    dl.push = (...items: DataLayerEntry[]) => {
      const n = original(...items);
      try {
        for (const item of items) this.consider(item);
      } catch {
        /* never break the site's own tracking */
      }
      return n;
    };
  }

  /** Entries pushed before the script loaded (this page's own events). */
  private scan() {
    const dl = (window as unknown as { dataLayer?: DataLayerEntry[] }).dataLayer;
    if (Array.isArray(dl)) for (const item of dl) this.consider(item);
  }

  private consider(item: unknown) {
    if (!item || typeof item !== "object" || this.seen.has(item)) return;
    this.seen.add(item);
    const name = (item as DataLayerEntry).event;
    if (typeof name !== "string" || !this.goals.has(name)) return;
    this.queue.push({ clientEventId: randomId("g_"), name, timestamp: Date.now() });
    try {
      this.onGoal?.(name);
    } catch {
      /* listener errors don't matter here */
    }
    this.timer ??= setTimeout(() => this.flush(), 1500);
  }

  flush() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.queue.length) return;
    const { visitorId, sessionId, visitorKey } = this.ids();
    const goals = this.queue.splice(0, 20).map((g) => ({
      ...g,
      anonymousVisitorId: visitorId,
      sessionId,
      ...(visitorKey ? { visitorKey } : {}),
    }));
    const body = JSON.stringify({ projectKey: this.projectKey, goals });
    try {
      void fetch(this.endpoint, {
        method: "POST",
        mode: "cors",
        credentials: "omit",
        keepalive: true,
        headers: { "Content-Type": "text/plain" },
        body,
      }).catch(() => undefined);
    } catch {
      /* offline: goals are best effort */
    }
    if (this.queue.length) this.flush();
  }
}
