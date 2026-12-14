/**
 * Calls this Medusa server's own admin API with the signed-in admin's session cookie.
 * (Plain fetch keeps these files free of extra dependencies.)
 */
async function adminFetch<T>(path: string): Promise<T> {
  const base = (import.meta.env.VITE_BACKEND_URL || "").replace(/\/+$/, "");
  const res = await fetch(`${base}${path}`, {
    credentials: "include",
    headers: { accept: "application/json" },
  });
  const body = (await res.json().catch(() => null)) as { message?: string } | null;
  if (!res.ok) throw new Error(body?.message || `Request failed (${res.status}).`);
  return body as T;
}

export const sdk = { client: { fetch: adminFetch } };

/* Response shapes of /admin/waypoint/* (kept in sync with the plugin's module types). */
export interface WaypointTour {
  id: string;
  name: string;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  triggerType: "AUTO" | "MANUAL";
  steps: number;
  updatedAt: string;
  started30d: number;
  completed30d: number;
  completionRate: number | null;
  health: { score: number; grade: string; provisional: boolean };
  topTip: string | null;
  editUrl: string;
  analyticsUrl: string;
}

export interface WaypointSummary {
  project: {
    id: string;
    name: string;
    domain: string;
    publicKey: string;
    site: string;
    dashboardUrl: string;
    newTourUrl: string;
    analyticsUrl: string;
  };
  totals30d: {
    visits: number;
    visitors: number;
    loggedInVisits: number;
    started: number;
    completed: number;
    completionRate: number | null;
    liveTours: number;
  };
  tours: WaypointTour[];
}

export interface WaypointCustomerTours {
  seen: boolean;
  profile: { firstSeenAt: string; lastSeenAt: string; visits: number } | null;
  tours: {
    id: string;
    name: string;
    status: string;
    shows: number;
    lastShownAt: string | null;
    result: "completed" | "skipped" | "in_progress";
    finishedAt: string | null;
  }[];
}
