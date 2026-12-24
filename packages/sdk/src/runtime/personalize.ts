import type { PublicTour } from "@waypoint/shared/api-types";
import { abVariant } from "@waypoint/shared/growth";
import { deviceMatches } from "./engine";

/** A tour as this visitor will see it: their device's steps, their language, their A/B text. */
export type VisitorTour = PublicTour & { variant?: "A" | "B" };

/** The page is in Arabic (html lang="ar…" or dir="rtl" with an /ar path). */
export function pageIsArabic(): boolean {
  const lang = (document.documentElement.lang || "").toLowerCase();
  if (lang.startsWith("ar")) return true;
  return document.documentElement.dir === "rtl" && /(^|\/)ar([-_]|\/|$)/i.test(location.pathname);
}

/**
 * Prepares tours for this visitor. Steps for the other device are left out (the server's
 * stepOrder is kept for analytics). Arabic text replaces the main text on Arabic pages; in an
 * A/B test, group B gets the B text. Empty alternatives fall back to the main text.
 */
export function personalize(tours: PublicTour[], visitorId: string): VisitorTour[] {
  const arabic = pageIsArabic();
  return tours.map((t) => {
    const variant = t.abTest ? abVariant(visitorId, t.id) : undefined;
    const steps = t.steps
      .filter((s) => deviceMatches(s.device))
      .map((s) => {
        let { title, description } = s;
        if (variant === "B") {
          title = s.titleB || title;
          description = s.descriptionB || description;
        }
        if (arabic) {
          title = s.titleAr || title;
          description = s.descriptionAr || description;
        }
        return { ...s, title, description };
      });
    return { ...t, steps, ...(variant ? { variant } : {}) };
  });
}
