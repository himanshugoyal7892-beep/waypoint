import { MedusaError } from "@medusajs/framework/utils";
import type { WaypointCustomerTours, WaypointPluginOptions, WaypointSummary } from "./types";

const PROJECT_KEY = /^pk_[A-Za-z0-9]{24}$/;

/**
 * Talks to the Waypoint server's integration API. Runs only on the Medusa server: the shared
 * secret never reaches the admin browser.
 */
export default class WaypointModuleService {
  protected readonly options: Required<Omit<WaypointPluginOptions, "customerIdField">> & {
    customerIdField: string;
  };

  constructor(_container: Record<string, unknown>, options: WaypointPluginOptions = {}) {
    this.options = {
      waypointUrl: (options.waypointUrl || process.env.WAYPOINT_URL || "").replace(/\/+$/, ""),
      projectKey: options.projectKey || process.env.WAYPOINT_PROJECT_KEY || "",
      integrationSecret: options.integrationSecret || process.env.WAYPOINT_INTEGRATION_SECRET || "",
      customerIdField: options.customerIdField || process.env.WAYPOINT_CUSTOMER_ID_FIELD || "id",
      timeoutMs: options.timeoutMs ?? 8000,
    };
  }

  /** What is missing from the setup, in plain words; empty when ready. */
  missingSettings(): string[] {
    const o = this.options;
    const missing: string[] = [];
    if (!/^https?:\/\//.test(o.waypointUrl)) missing.push("WAYPOINT_URL");
    if (!PROJECT_KEY.test(o.projectKey)) missing.push("WAYPOINT_PROJECT_KEY");
    if (o.integrationSecret.length < 32) missing.push("WAYPOINT_INTEGRATION_SECRET");
    return missing;
  }

  get customerIdField() {
    return this.options.customerIdField;
  }

  /** The value of a customer that the storefront sends to Waypoint as the user id. */
  customerIdentifier(customer: { id: string; metadata?: Record<string, unknown> | null }) {
    const field = this.options.customerIdField;
    if (field === "id") return customer.id;
    if (field.startsWith("metadata.")) {
      const v = customer.metadata?.[field.slice("metadata.".length)];
      return v === undefined || v === null || v === "" ? null : String(v);
    }
    return null;
  }

  async getSummary(): Promise<WaypointSummary> {
    return this.get<WaypointSummary>(
      `/api/integration/v1/projects/${this.options.projectKey}/summary`,
    );
  }

  async getCustomerTours(identifier: string): Promise<WaypointCustomerTours> {
    return this.get<WaypointCustomerTours>(
      `/api/integration/v1/projects/${this.options.projectKey}/customers/${encodeURIComponent(identifier)}/tours`,
    );
  }

  protected async get<T>(path: string): Promise<T> {
    const missing = this.missingSettings();
    if (missing.length)
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        `Waypoint isn't set up yet. Missing: ${missing.join(", ")}.`,
      );
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.options.timeoutMs);
    let res: Response;
    try {
      res = await fetch(`${this.options.waypointUrl}${path}`, {
        headers: {
          authorization: `Bearer ${this.options.integrationSecret}`,
          accept: "application/json",
        },
        signal: ctrl.signal,
      });
    } catch {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        `Couldn't reach Waypoint at ${this.options.waypointUrl}.`,
      );
    } finally {
      clearTimeout(timer);
    }
    if (res.status === 401)
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Waypoint rejected the integration secret. It must match WAYPOINT_INTEGRATION_SECRET on the Waypoint server.",
      );
    if (res.status === 404)
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        "Waypoint has no project with this WAYPOINT_PROJECT_KEY.",
      );
    if (!res.ok)
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        `Waypoint answered with an error (${res.status}).`,
      );
    return (await res.json()) as T;
  }
}
