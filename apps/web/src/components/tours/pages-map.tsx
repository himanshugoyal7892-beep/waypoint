"use client";

import { AlertTriangle } from "lucide-react";
import Link from "next/link";
import { journeyOf } from "./tour-labels";
import type { TourRow } from "./tours-table";

type Who = "out" | "in";

interface Cell {
  tours: TourRow[];
}

/**
 * Which tour a visitor gets on each page of the site, for logged-out and logged-in visitors.
 * Only published automatic tours count. When two share a page for the same visitor, only the
 * one with the highest priority starts, so the map says which.
 */
export function PagesMap({ rows, base }: { rows: TourRow[]; base: string }) {
  const live = rows.filter((r) => r.status === "PUBLISHED" && r.triggerType === "AUTO");
  const pages = new Map<string, Record<Who, Cell>>();
  for (const t of live) {
    const row = pages.get(t.startUrl) ?? { out: { tours: [] }, in: { tours: [] } };
    if (t.loginState !== "LOGGED_IN") row.out.tours.push(t);
    if (t.loginState !== "LOGGED_OUT") row.in.tours.push(t);
    pages.set(t.startUrl, row);
  }
  const list = [...pages.entries()].sort(([a], [b]) => a.localeCompare(b));
  const conflicts = list.filter(([, r]) => r.out.tours.length > 1 || r.in.tours.length > 1).length;

  if (list.length === 0)
    return (
      <p className="rounded-xl border border-dashed border-border-strong bg-card/70 px-4 py-10 text-center text-sm text-muted-foreground">
        No published automatic tours yet. Publish a tour to see which page it covers.
      </p>
    );

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {list.length} {list.length === 1 ? "page" : "pages"} covered by published automatic tours.
        {conflicts > 0 &&
          ` On ${conflicts} ${conflicts === 1 ? "page" : "pages"} two tours compete for the same visitor; the higher priority one starts.`}
      </p>
      <div className="overflow-x-auto rounded-xl border border-border bg-card shadow-card">
        <table className="w-full text-sm">
          <caption className="sr-only">
            Tours by page and by whether the visitor is logged in
          </caption>
          <thead className="border-b border-border bg-muted/40 text-left text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="px-4 py-2.5 font-medium">
                Page
              </th>
              <th scope="col" className="px-4 py-2.5 font-medium">
                Logged-out visitors see
              </th>
              <th scope="col" className="px-4 py-2.5 font-medium">
                Logged-in visitors see
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {list.map(([path, r]) => (
              <tr key={path} className="align-top">
                <th scope="row" className="px-4 py-3 text-left font-mono text-xs font-normal">
                  {path}
                </th>
                <CellView cell={r.out} base={base} />
                <CellView cell={r.in} base={base} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function CellView({ cell, base }: { cell: Cell; base: string }) {
  if (cell.tours.length === 0)
    return <td className="px-4 py-3 text-xs text-muted-foreground">No tour</td>;
  // Same order the visitor script uses: highest priority first.
  const sorted = [...cell.tours].sort((a, b) => b.priority - a.priority);
  const [winner, ...rest] = sorted;
  return (
    <td className="px-4 py-3">
      <TourLink t={winner!} base={base} showPriority={rest.length > 0} />
      {rest.length > 0 && (
        <div className="mt-1.5 rounded-md bg-warning-soft px-2 py-1.5 text-xs">
          <p className="flex items-center gap-1 font-medium">
            <AlertTriangle className="size-3.5 text-warning" aria-hidden />
            Also matches here; starts only when the one above doesn’t:
          </p>
          <ul className="mt-1 space-y-0.5">
            {rest.map((t) => (
              <li key={t.id}>
                <TourLink t={t} base={base} muted showPriority />
              </li>
            ))}
          </ul>
        </div>
      )}
    </td>
  );
}

function TourLink({
  t,
  base,
  muted,
  showPriority,
}: {
  t: TourRow;
  base: string;
  muted?: boolean;
  showPriority?: boolean;
}) {
  const { journey, title } = journeyOf(t.name);
  return (
    <Link
      href={`${base}/tours/${t.id}`}
      className={
        muted ? "text-foreground hover:underline" : "font-medium hover:text-primary hover:underline"
      }
    >
      {journey !== "Other tours" && <span className="text-muted-foreground">{journey} · </span>}
      {title}
      {showPriority && (
        <span className="ml-1.5 text-xs font-normal text-muted-foreground">
          priority {t.priority}
        </span>
      )}
    </Link>
  );
}
