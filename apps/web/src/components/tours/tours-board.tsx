"use client";

import {
  BarChart3,
  ExternalLink,
  LayoutGrid,
  List,
  Map as MapIcon,
  Pencil,
  Route,
  Search,
  Users,
} from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { HealthBadge } from "@/components/insights";
import { TourStatusBadge } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { PagesMap } from "./pages-map";
import { journeyOf, tryOnSiteUrl, whoLabels } from "./tour-labels";
import { ToursTable, type TourRow } from "./tours-table";

type View = "journeys" | "list" | "pages";
const VIEW_KEY = "waypoint:tours-view";

export function ToursBoard({
  rows,
  base,
  sites,
}: {
  rows: TourRow[];
  base: string;
  sites: { origin: string; label: string }[];
}) {
  const [view, setView] = React.useState<View>("journeys");
  const [q, setQ] = React.useState("");

  React.useEffect(() => {
    try {
      const saved = localStorage.getItem(VIEW_KEY);
      if (saved === "list" || saved === "journeys" || saved === "pages") setView(saved);
    } catch {
      /* storage can be unavailable */
    }
  }, []);
  const choose = (v: View) => {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* ignore */
    }
  };

  const needle = q.trim().toLowerCase();
  const filtered = needle
    ? rows.filter((r) =>
        [r.name, r.description ?? "", r.startUrl].some((s) => s.toLowerCase().includes(needle)),
      )
    : rows;

  const groups = React.useMemo(() => {
    const map = new Map<string, TourRow[]>();
    for (const r of filtered) {
      const { journey } = journeyOf(r.name);
      map.set(journey, [...(map.get(journey) ?? []), r]);
    }
    return [...map.entries()]
      .map(([journey, list]) => ({
        journey,
        list: [...list].sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true })),
        started: list.reduce((n, r) => n + r.started30d, 0),
      }))
      .sort((a, b) =>
        a.journey === "Other tours"
          ? 1
          : b.journey === "Other tours"
            ? -1
            : a.journey.localeCompare(b.journey),
      );
  }, [filtered]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full max-w-sm">
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label="Search tours"
            placeholder="Search by name or page"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="bg-card pl-9"
          />
        </div>
        <div
          role="radiogroup"
          aria-label="View"
          className="inline-flex rounded-lg border border-border bg-card p-0.5 shadow-card"
        >
          {(
            [
              ["journeys", "Journeys", LayoutGrid],
              ["list", "List", List],
              ["pages", "Pages", MapIcon],
            ] as const
          ).map(([v, label, Icon]) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={view === v}
              onClick={() => choose(v)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors",
                view === v ? "bg-primary-soft text-primary" : "hover:text-foreground",
              )}
            >
              <Icon className="size-4" aria-hidden />
              {label}
            </button>
          ))}
        </div>
      </div>

      {view === "pages" ? (
        <PagesMap rows={filtered} base={base} />
      ) : view === "list" ? (
        <ToursTable rows={filtered} base={base} sites={sites} />
      ) : filtered.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border-strong bg-card/70 px-4 py-10 text-center text-sm text-muted-foreground">
          No tours match “{q}”.{" "}
          <button
            type="button"
            onClick={() => setQ("")}
            className="font-medium text-primary hover:underline"
          >
            Clear search
          </button>
        </p>
      ) : (
        <div className="space-y-8">
          {groups.map((g) => (
            <section key={g.journey} aria-labelledby={`j-${g.journey}`}>
              <div className="mb-3 flex items-baseline justify-between gap-3 border-b border-border pb-2">
                <h2 id={`j-${g.journey}`} className="flex items-center gap-2 text-lg font-semibold">
                  <Route className="size-4 text-primary" aria-hidden />
                  {g.journey}
                  <span className="text-sm font-normal text-muted-foreground">
                    {g.list.length} {g.list.length === 1 ? "tour" : "tours"}
                  </span>
                </h2>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {g.started.toLocaleString()} starts in 30 days
                </p>
              </div>
              <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {g.list.map((t) => (
                  <TourCard key={t.id} t={t} base={base} sites={sites} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {filtered.length} of {rows.length} {rows.length === 1 ? "tour" : "tours"}
      </p>
    </div>
  );
}

function TourCard({
  t,
  base,
  sites,
}: {
  t: TourRow;
  base: string;
  sites: { origin: string; label: string }[];
}) {
  const { title } = journeyOf(t.name);
  const rate = t.started30d > 0 ? Math.round((t.completed30d / t.started30d) * 100) : null;
  const tries =
    t.status === "PUBLISHED"
      ? sites
          .map((s) => ({ ...s, href: tryOnSiteUrl(s.origin, t.startUrl, t.id) }))
          .filter((s): s is typeof s & { href: string } => s.href !== null)
      : [];
  return (
    <li className="group relative flex flex-col rounded-xl border border-border bg-card p-4 shadow-card transition-[box-shadow,border-color] hover:border-primary/40 hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <Link
          href={`${base}/tours/${t.id}`}
          className="min-w-0 font-semibold leading-snug after:absolute after:inset-0 after:rounded-xl after:content-[''] group-hover:text-primary focus-visible:outline-none"
        >
          {title}
        </Link>
        <TourStatusBadge status={t.status} />
      </div>
      <p className="mt-1 truncate font-mono text-xs text-muted-foreground" title={t.startUrl}>
        {t.startUrl}
      </p>
      <p className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
        <Users className="size-3.5 text-muted-foreground" aria-hidden />
        <span className="sr-only">Who sees it:</span>
        {whoLabels(t).map((w) => (
          <span key={w} className="rounded-full bg-muted px-2 py-0.5 text-foreground">
            {w}
          </span>
        ))}
      </p>
      <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-border pt-3 text-xs">
        <div>
          <dt className="text-muted-foreground">Steps</dt>
          <dd className="mt-0.5 text-base font-semibold tabular-nums">{t.steps}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Starts, 30 d</dt>
          <dd className="mt-0.5 text-base font-semibold tabular-nums">
            {t.started30d.toLocaleString()}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Finished</dt>
          <dd className="mt-0.5 text-base font-semibold tabular-nums">
            {rate === null ? "–" : `${rate}%`}
          </dd>
        </div>
      </dl>
      <div className="relative z-10 mt-3 flex flex-wrap items-center gap-1">
        {t.health ? <HealthBadge health={t.health} size="sm" /> : null}
        <span className="flex-1" />
        {tries.map((s) => (
          <a
            key={s.origin}
            href={s.href}
            target="_blank"
            rel="noopener noreferrer"
            title={`Start this tour on ${s.label}`}
            className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <ExternalLink className="size-3.5" aria-hidden />
            {/(^|\s)UAT\b/.test(s.label) ? "UAT" : "Live"}
            <span className="sr-only">: start this tour on {s.label}</span>
          </a>
        ))}
        <Button variant="ghost" size="icon" asChild>
          <Link href={`${base}/tours/${t.id}/analytics`} aria-label={`Analytics for ${t.name}`}>
            <BarChart3 aria-hidden />
          </Link>
        </Button>
        <Button variant="ghost" size="icon" asChild>
          <Link href={`${base}/tours/${t.id}`} aria-label={`Edit ${t.name}`}>
            <Pencil aria-hidden />
          </Link>
        </Button>
      </div>
    </li>
  );
}
