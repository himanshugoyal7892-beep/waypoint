/** Short, human labels for a tour's targeting, shared by the tours list and journeys view. */

export interface TourWho {
  loginState: "ANY" | "LOGGED_IN" | "LOGGED_OUT";
  frequency: "ONCE" | "UNTIL_COMPLETED" | "INTERVAL" | "ALWAYS";
  intervalDays: number | null;
  device: "ANY" | "DESKTOP" | "MOBILE";
  audience: "ALL" | "NEW_USERS" | "DORMANT_USERS" | "EXISTING_USERS";
}

export function whoLabels(t: TourWho): string[] {
  const out: string[] = [];
  out.push(
    t.loginState === "LOGGED_IN"
      ? "Logged in"
      : t.loginState === "LOGGED_OUT"
        ? "Logged out"
        : "Everyone",
  );
  if (t.audience === "NEW_USERS") out.push("New visitors");
  if (t.audience === "DORMANT_USERS") out.push("Returning after a break");
  if (t.audience === "EXISTING_USERS") out.push("Existing visitors");
  out.push(
    t.frequency === "ALWAYS"
      ? "Every time"
      : t.frequency === "UNTIL_COMPLETED"
        ? "Until finished"
        : t.frequency === "INTERVAL"
          ? `Every ${t.intervalDays ?? "few"} days`
          : "Once",
  );
  if (t.device === "DESKTOP") out.push("Desktop");
  if (t.device === "MOBILE") out.push("Phone");
  return out;
}

/**
 * The journey a tour belongs to, from its name: "RFQ 2 · Request a quote" → "RFQ",
 * "Browse · Brands" → "Browse". Names without " · " go to "Other tours".
 */
export function journeyOf(name: string): { journey: string; title: string } {
  const i = name.indexOf(" · ");
  if (i <= 0) return { journey: "Other tours", title: name };
  const head = name.slice(0, i).trim();
  return { journey: head.replace(/\s+\d+$/, "") || head, title: name.slice(i + 3).trim() };
}

/** A link that opens the tour on the live site, or null when the start page is a pattern. */
export function tryOnSiteUrl(origin: string, startUrl: string, tourId: string): string | null {
  if (startUrl.includes("*")) return null;
  try {
    const u = new URL(startUrl, origin);
    u.searchParams.set("tour_start", tourId);
    return u.toString();
  } catch {
    return null;
  }
}

/** Sites a tour can be tried on: allowed origins, without local development hosts. */
export function liveOrigins(allowedOrigins: string[]): { origin: string; label: string }[] {
  return allowedOrigins
    .filter((o) => !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(o))
    .map((origin) => {
      const host = origin.replace(/^https?:\/\//, "");
      return { origin, label: /(^|[.-])uat([.-]|$)/i.test(host) ? `UAT · ${host}` : host };
    });
}
