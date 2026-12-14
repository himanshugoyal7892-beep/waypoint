/** Plugin options, set in medusa-config.ts. Each falls back to an environment variable. */
export interface WaypointPluginOptions {
  /** Waypoint address, e.g. https://waypoint.redingtonpartner.com (env WAYPOINT_URL). */
  waypointUrl?: string;
  /** The Waypoint project's public key, pk_… (env WAYPOINT_PROJECT_KEY). */
  projectKey?: string;
  /** Same value as WAYPOINT_INTEGRATION_SECRET on the Waypoint server (env of the same name). */
  integrationSecret?: string;
  /**
   * Which customer value the storefront passes to Waypoint as the logged-in user id:
   * "id" (Medusa customer id, default) or "metadata.<key>", e.g. "metadata.customer_code".
   */
  customerIdField?: string;
  /** Request timeout in ms (default 8000). */
  timeoutMs?: number;
}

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
