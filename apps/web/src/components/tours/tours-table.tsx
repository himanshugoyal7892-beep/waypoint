"use client";

import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  ExternalLink,
  Hand,
  Loader2,
  Pencil,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { HealthBadge } from "@/components/insights";
import { TourStatusBadge } from "@/components/layout";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api-client";
import type { HealthResult as TourHealth } from "@/server/insights/health";
import { cn } from "@/lib/utils";
import { tryOnSiteUrl, whoLabels, type TourWho } from "./tour-labels";

export interface TourRow extends TourWho {
  id: string;
  name: string;
  description: string | null;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  startUrl: string;
  triggerType: "AUTO" | "MANUAL";
  steps: number;
  updatedAt: string;
  health: TourHealth | null;
  started30d: number;
  completed30d: number;
  priority: number;
}

type BulkAction = "publish" | "unpublish" | "archive";
const BULK: Record<BulkAction, { label: string; done: string; from: TourRow["status"][] }> = {
  publish: { label: "Publish", done: "Published", from: ["DRAFT"] },
  unpublish: { label: "Unpublish", done: "Unpublished", from: ["PUBLISHED"] },
  archive: { label: "Archive", done: "Archived", from: ["DRAFT", "PUBLISHED"] },
};

type SortKey = "name" | "health" | "steps" | "updatedAt" | "started";

const rel = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
function ago(iso: string) {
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

export function ToursTable({
  rows,
  base,
  sites = [],
}: {
  rows: TourRow[];
  base: string;
  sites?: { origin: string; label: string }[];
}) {
  const [sort, setSort] = React.useState<{ key: SortKey; dir: 1 | -1 }>({
    key: "updatedAt",
    dir: -1,
  });
  const router = useRouter();
  const toast = useToast();
  const [picked, setPicked] = React.useState<Set<string>>(new Set());
  const [busy, setBusy] = React.useState<BulkAction | null>(null);
  // Forget picks that are no longer listed (search or status filter changed).
  React.useEffect(() => {
    setPicked((p) => new Set([...p].filter((id) => rows.some((r) => r.id === id))));
  }, [rows]);
  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const allPicked = rows.length > 0 && rows.every((r) => picked.has(r.id));

  async function bulk(action: BulkAction) {
    const targets = rows.filter((r) => picked.has(r.id) && BULK[action].from.includes(r.status));
    if (!targets.length) return;
    setBusy(action);
    let ok = 0;
    const failed: string[] = [];
    for (const t of targets) {
      try {
        await apiFetch(`/api/admin/v1/tours/${t.id}/${action}`, { method: "POST" });
        ok++;
      } catch {
        failed.push(t.name);
      }
    }
    setBusy(null);
    setPicked(new Set());
    if (ok) toast.success(`${BULK[action].done} ${ok} ${ok === 1 ? "tour" : "tours"}`);
    if (failed.length)
      toast.error(
        `${failed.length} couldn’t be ${BULK[action].done.toLowerCase()}`,
        action === "publish"
          ? `Open each to see what’s missing: ${failed.join(", ")}`
          : failed.join(", "),
      );
    router.refresh();
  }

  const shown = React.useMemo(() => {
    const list = rows;
    const val = (r: TourRow): string | number =>
      sort.key === "health"
        ? (r.health?.score ?? -1)
        : sort.key === "started"
          ? r.started30d
          : sort.key === "updatedAt"
            ? Date.parse(r.updatedAt)
            : sort.key === "steps"
              ? r.steps
              : r.name.toLowerCase();
    return [...list].sort((a, b) => (val(a) > val(b) ? 1 : val(a) < val(b) ? -1 : 0) * sort.dir);
  }, [rows, sort]);

  const header = (key: SortKey, label: string, className?: string) => {
    const on = sort.key === key;
    return (
      <th
        scope="col"
        aria-sort={on ? (sort.dir === 1 ? "ascending" : "descending") : "none"}
        className={cn("px-4 py-2.5 font-medium", className)}
      >
        <button
          type="button"
          onClick={() =>
            setSort((s) => ({
              key,
              dir: s.key === key ? (s.dir === 1 ? -1 : 1) : key === "name" ? 1 : -1,
            }))
          }
          className={cn(
            "inline-flex items-center gap-1 rounded hover:text-foreground",
            on && "text-foreground",
          )}
        >
          {label}
          {on &&
            (sort.dir === 1 ? (
              <ArrowUp className="size-3" aria-hidden />
            ) : (
              <ArrowDown className="size-3" aria-hidden />
            ))}
        </button>
      </th>
    );
  };

  const pickedRows = rows.filter((r) => picked.has(r.id));
  return (
    <div className="space-y-3">
      {pickedRows.length > 0 && (
        <div
          role="toolbar"
          aria-label="Actions for selected tours"
          className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/30 bg-primary-soft px-4 py-2.5 text-sm"
        >
          <span className="font-medium text-primary">{pickedRows.length} selected</span>
          <span className="flex-1" />
          {(Object.keys(BULK) as BulkAction[]).map((a) => {
            const n = pickedRows.filter((r) => BULK[a].from.includes(r.status)).length;
            return (
              <Button
                key={a}
                size="sm"
                variant={a === "publish" ? "default" : "outline"}
                disabled={n === 0 || busy !== null}
                onClick={() => bulk(a)}
              >
                {busy === a && <Loader2 className="animate-spin" aria-hidden />}
                {BULK[a].label}
                {n > 0 && n < pickedRows.length ? ` (${n})` : ""}
              </Button>
            );
          })}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setPicked(new Set())}
            disabled={busy !== null}
          >
            Clear
          </Button>
        </div>
      )}
      <div className="overflow-x-auto rounded-xl border border-border bg-card shadow-card">
        <table className="w-full text-sm">
          <caption className="sr-only">
            Tours in this project. Column headers sort the list.
          </caption>
          <thead className="border-b border-border bg-muted/40 text-left text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="w-10 py-2.5 pl-4">
                <input
                  type="checkbox"
                  aria-label="Select all tours"
                  checked={allPicked}
                  onChange={() => setPicked(allPicked ? new Set() : new Set(rows.map((r) => r.id)))}
                  className="size-4 accent-[var(--color-primary)]"
                />
              </th>
              {header("name", "Tour")}
              <th scope="col" className="px-4 py-2.5 font-medium">
                Status
              </th>
              <th scope="col" className="px-4 py-2.5 font-medium">
                Who
              </th>
              {header("health", "Health")}
              {header("started", "Starts, 30 d", "text-right")}
              {header("steps", "Steps", "text-right")}
              {header("updatedAt", "Updated")}
              <th scope="col" className="px-4 py-2.5">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {shown.map((t) => (
              <tr
                key={t.id}
                className={cn(
                  "group relative transition-colors hover:bg-muted/50",
                  picked.has(t.id) && "bg-primary-soft/60",
                )}
              >
                <td className="relative z-10 w-10 py-3 pl-4">
                  <input
                    type="checkbox"
                    aria-label={`Select ${t.name}`}
                    checked={picked.has(t.id)}
                    onChange={() => toggle(t.id)}
                    className="size-4 accent-[var(--color-primary)]"
                  />
                </td>
                <td className="max-w-[26rem] px-4 py-3">
                  <Link
                    href={`${base}/tours/${t.id}`}
                    className="font-medium after:absolute after:inset-0 after:content-[''] focus-visible:outline-none group-hover:text-primary"
                  >
                    {t.name}
                  </Link>
                  <p className="mt-0.5 flex items-center gap-2 truncate text-xs text-muted-foreground">
                    <span
                      className="inline-flex items-center gap-1"
                      title={
                        t.triggerType === "AUTO" ? "Starts automatically" : "Starts from a link"
                      }
                    >
                      {t.triggerType === "AUTO" ? (
                        <Zap className="size-3" aria-hidden />
                      ) : (
                        <Hand className="size-3" aria-hidden />
                      )}
                      {t.triggerType === "AUTO" ? "Automatic" : "Manual"}
                    </span>
                    <span aria-hidden>on</span>
                    <span className="truncate font-mono">{t.startUrl}</span>
                  </p>
                </td>
                <td className="px-4 py-3">
                  <TourStatusBadge status={t.status} />
                </td>
                <td className="px-4 py-3">
                  <div className="flex max-w-[16rem] flex-wrap gap-1">
                    {whoLabels(t).map((w) => (
                      <span
                        key={w}
                        className="rounded-full bg-muted px-2 py-0.5 text-xs whitespace-nowrap"
                      >
                        {w}
                      </span>
                    ))}
                  </div>
                </td>
                <td className="px-4 py-3">
                  {t.health ? (
                    <HealthBadge health={t.health} size="sm" />
                  ) : (
                    <span className="text-xs text-muted-foreground">Not enough data</span>
                  )}
                </td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {t.started30d.toLocaleString()}
                  {t.started30d > 0 && (
                    <span className="block text-xs text-muted-foreground">
                      {Math.round((t.completed30d / t.started30d) * 100)}% finished
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-right tabular-nums">{t.steps}</td>
                <td className="px-4 py-3 text-xs whitespace-nowrap text-muted-foreground">
                  <time dateTime={t.updatedAt} title={new Date(t.updatedAt).toLocaleString()}>
                    {ago(t.updatedAt)}
                  </time>
                </td>
                <td className="relative z-10 px-3 py-3">
                  <div className="flex justify-end gap-1 opacity-70 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                    {t.status === "PUBLISHED" &&
                      sites.map((s) => {
                        const href = tryOnSiteUrl(s.origin, t.startUrl, t.id);
                        return href ? (
                          <Button key={s.origin} variant="ghost" size="icon" asChild>
                            <a
                              href={href}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Start ${t.name} on ${s.label}`}
                              title={`Start on ${s.label}`}
                            >
                              <ExternalLink aria-hidden />
                            </a>
                          </Button>
                        ) : null;
                      })}
                    <Button variant="ghost" size="icon" asChild>
                      <Link href={`${base}/tours/${t.id}`} aria-label={`Edit ${t.name}`}>
                        <Pencil aria-hidden />
                      </Link>
                    </Button>
                    <Button variant="ghost" size="icon" asChild>
                      <Link
                        href={`${base}/tours/${t.id}/analytics`}
                        aria-label={`Analytics for ${t.name}`}
                      >
                        <BarChart3 aria-hidden />
                      </Link>
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
