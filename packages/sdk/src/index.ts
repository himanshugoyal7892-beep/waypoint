import { PRODUCT } from "@waypoint/shared/product-config";
import { dataLayerEntry, pushToDataLayer } from "./analytics/data-layer";
import { GoalWatcher } from "./analytics/goals";
import { EventQueue } from "./analytics/queue";
import { fetchTours } from "./api";
import {
  BUILDER_CLOSED_EVENT,
  BUILDER_OPEN_KEY,
  hasLiveToken,
  showLauncher,
} from "./builder-launch";
import { readConfig } from "./config";
import { sessionId, visitorId } from "./ids";
import { TourEngine } from "./runtime/engine";
import { pageIsArabic, personalize } from "./runtime/personalize";
import { safeStore } from "./storage";
import { watchUrl } from "./url/watch";
import { navigateTo } from "./navigate";
import { ChecklistWidget, HelpButton } from "./ui/extras";
import { AR_LABELS, TourUI } from "./ui/tooltip";
import { VisitClient } from "./visits";

export const VERSION = "0.7.0";

declare global {
  interface Window {
    ProductTourConfig?: {
      projectId?: string;
      apiBase?: string;
      debug?: boolean;
      builder?: boolean;
      /** Set by the preview bookmark: plays tours for the presenter, ignoring targeting rules. */
      preview?: boolean;
      /** false stops tour events going to window.dataLayer (Google Tag Manager). Default: on. */
      dataLayerEvents?: boolean;
    };
    ProductTour?: {
      version: string;
      start(tourId: string): Promise<boolean>;
      stop(): void;
      reset(): void;
      destroy(): void;
      /**
       * Tells Waypoint who is logged in, for targeting (new / returning / existing users).
       * Only needed on sites that can't use the no-code "who is this user" setting.
       */
      identify(userId: string | number | null, traits?: { signedUpAt?: string | Date }): void;
    };
    __ptourLoaded?: boolean;
  }
}

// Captured synchronously: document.currentScript is only set while this script executes.
const scriptSrc = (document.currentScript as HTMLScriptElement | null)?.src ?? null;

export function boot(): void {
  if (window.__ptourLoaded) return; // snippet included twice
  window.__ptourLoaded = true;

  const config = readConfig(window.ProductTourConfig, scriptSrc);
  if (!config) {
    console.warn(
      `[${PRODUCT.name}] Missing or invalid ProductTourConfig.projectId; tours are disabled.`,
    );
    return;
  }
  const log = config.debug ? (m: string) => console.warn(`[${PRODUCT.name}] ${m}`) : undefined;

  const params = new URLSearchParams(location.search);
  const local = safeStore("local");
  const session = safeStore("session");
  const wantsBuilder =
    params.has(PRODUCT.sdk.builderQueryParam) ||
    params.has(PRODUCT.sdk.previewQueryParam) ||
    window.ProductTourConfig?.builder === true;
  // The builder was open in this tab before the reload / page change: open it again.
  const reopenBuilder =
    session.get(BUILDER_OPEN_KEY) === "1" && (hasLiveToken(session) || hasLiveToken(local));
  if (!reopenBuilder) session.remove(BUILDER_OPEN_KEY);

  const openBuilder = () => {
    session.set(BUILDER_OPEN_KEY, "1");
    loadBuilder(config.apiBase, config.projectKey, params.get(PRODUCT.sdk.previewQueryParam));
  };
  // When the builder is kept on in this browser, closing the panel brings back the launcher.
  const launcherAfterClose = (beforeOpen?: () => void) =>
    window.addEventListener(BUILDER_CLOSED_EVENT, () => {
      if (hasLiveToken(local))
        showLauncher(() => {
          beforeOpen?.();
          openBuilder();
        });
    });

  if (wantsBuilder || reopenBuilder) {
    // Builder mode: visitor tours don't run; the builder bundle is loaded on demand.
    launcherAfterClose();
    openBuilder();
    return;
  }

  let maxAuto: number | null = null;
  const visits = new VisitClient(config.apiBase, config.projectKey, local, session);
  const analytics = new EventQueue(
    `${config.apiBase}/api/public/v1/events`,
    config.projectKey,
    () => ({
      visitorId: visitorId(local),
      sessionId: sessionId(session),
      visitorKey: visits.visitorKey,
    }),
  );
  const ids = () => ({
    visitorId: visitorId(local),
    sessionId: sessionId(session),
    visitorKey: visits.visitorKey,
  });
  let ga4 = false;
  let checklistOn = false;
  const checklist = new ChecklistWidget();
  const refreshChecklist = async () => {
    if (!checklistOn) return checklist.update(null);
    // Only for visitors the site has identified (logged-in partners), once the visit is known.
    await visits.eligible();
    const vk = visits.visitorKey;
    if (!vk || !visits.identified) return checklist.update(null);
    try {
      const r = await fetch(
        `${config.apiBase}/api/public/v1/projects/${encodeURIComponent(config.projectKey)}/checklist?vk=${vk}`,
        { mode: "cors", credentials: "omit" },
      );
      if (r.ok) checklist.update(await r.json());
    } catch {
      /* offline: no checklist */
    }
  };
  const goals = new GoalWatcher(
    `${config.apiBase}/api/public/v1/goals`,
    config.projectKey,
    ids,
    () => setTimeout(() => void refreshChecklist(), 2500),
  );
  if (pageIsArabic()) TourUI.labels = AR_LABELS;
  const engine = new TourEngine({
    loadTours: async (path, fresh) => {
      const res = await fetchTours(config.apiBase, config.projectKey, path, fresh);
      visits.setIdentityConfig(res.identity);
      maxAuto = res.settings?.maxAutoToursPerVisit ?? null;
      TourUI.setTheme(res.settings?.themeColor ?? null, res.settings?.tip ?? null);
      ga4 = res.settings?.ga4 === true;
      if (window.ProductTourConfig?.preview !== true) goals.setGoals(res.settings?.goals);
      const wantChecklist = !!res.settings?.checklist && window.ProductTourConfig?.preview !== true;
      if (wantChecklist !== checklistOn || wantChecklist) {
        checklistOn = wantChecklist;
        void refreshChecklist();
      }
      const tours = personalize(res.tours, visitorId(local));
      helpOn = res.settings?.helpButton === true;
      queueMicrotask(() => help.update(engine.pageTours, helpOn));
      return tours;
    },
    maxAutoToursPerVisit: () => maxAuto,
    ...(window.ProductTourConfig?.preview === true
      ? {}
      : { eligibleTours: () => visits.eligible() }),
    analytics,
    local,
    session,
    navigate: (path) => navigateTo(path),
    log,
    // Tour moments for the site's own tags (GA4, CRM), unless turned off or a presenter preview.
    ...(window.ProductTourConfig?.dataLayerEvents === false ||
    window.ProductTourConfig?.preview === true
      ? {}
      : {
          onEvent: (m) => {
            pushToDataLayer(m);
            // GA4 directly too, when the project asks and the site has gtag().
            const gtag = (window as unknown as { gtag?: (...a: unknown[]) => void }).gtag;
            if (ga4 && typeof gtag === "function") {
              const e = dataLayerEntry(m);
              if (e) gtag("event", e.event, e.waypoint);
            }
          },
        }),
  });
  let helpOn = false;
  const help = new HelpButton((id) => void engine.start(id));
  // ?tour_start=<id>: a link that opens the page with a tour running. Read it, then remove it
  // from the address bar so a reload doesn't restart the tour.
  const linkedTour = params.get(PRODUCT.sdk.startQueryParam);
  if (linkedTour) {
    try {
      const url = new URL(location.href);
      url.searchParams.delete(PRODUCT.sdk.startQueryParam);
      history.replaceState(history.state, "", url.toString());
    } catch {
      /* address bar left as is */
    }
  }

  // No visitor tours under the builder (opened from the launcher on this page).
  const stopWatching = watchUrl(() => {
    if (!window.__ptourBuilderActive) void engine.evaluate();
  });
  if (hasLiveToken(local)) {
    const beforeOpen = () => engine.stop();
    launcherAfterClose(beforeOpen);
    showLauncher(() => {
      beforeOpen();
      openBuilder();
    });
  }

  window.ProductTour = {
    version: VERSION,
    start: (tourId) => engine.start(String(tourId)),
    stop: () => engine.stop(),
    reset: () => engine.reset(),
    identify: (userId, traits) => {
      const id = userId === null || userId === undefined ? "" : String(userId).trim();
      let signedUpAt: string | undefined;
      if (traits?.signedUpAt) {
        const d = new Date(traits.signedUpAt);
        if (!Number.isNaN(d.getTime())) signedUpAt = d.toISOString();
      }
      visits.identify(
        id ? { userId: id.slice(0, 200), ...(signedUpAt ? { signedUpAt } : {}) } : null,
      );
      if (!engine.isActive) void engine.evaluate();
    },
    destroy: () => {
      engine.destroy();
      stopWatching();
      analytics.destroy();
      window.__ptourLoaded = false;
    },
  };

  const run = () => {
    if (linkedTour && /^[A-Za-z0-9_-]{1,64}$/.test(linkedTour))
      void engine.start(linkedTour).then((ok) => {
        if (!ok) void engine.evaluate();
      });
    else void engine.evaluate();
  };
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", run, { once: true });
  else run();
}

function loadBuilder(apiBase: string, projectKey: string, tourId: string | null) {
  if (window.__ptourBuilderActive) return;
  window.__ptourBuilderInit = { apiBase, projectKey, tourId };
  const s = document.createElement("script");
  s.async = true;
  s.src = `${apiBase}/sdk/product-tour-builder.js?v=${VERSION}`;
  (document.head || document.documentElement).appendChild(s);
}

try {
  boot();
} catch (err) {
  // Never break the host page.
  console.warn(`[${PRODUCT.name}] failed to start`, err);
}
