export const pct = (n: number | null) => (n === null ? "–" : `${n}%`);
export const num = (n: number) => n.toLocaleString("en");

const rel = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
export function ago(iso: string | null) {
  if (!iso) return "–";
  const mins = Math.round((Date.parse(iso) - Date.now()) / 60000);
  if (Math.abs(mins) < 60) return rel.format(mins, "minute");
  const hours = Math.round(mins / 60);
  if (Math.abs(hours) < 24) return rel.format(hours, "hour");
  const days = Math.round(hours / 24);
  if (Math.abs(days) < 30) return rel.format(days, "day");
  return new Date(iso).toLocaleDateString("en", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** Message from a Medusa js-sdk error, or a fallback. */
export function errorText(err: unknown) {
  const m = (err as { message?: string })?.message;
  return m && m.length < 300 ? m : "Couldn't load data from Waypoint.";
}
