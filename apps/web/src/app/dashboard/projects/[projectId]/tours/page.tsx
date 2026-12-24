import { TOUR_STATUSES, type TourStatus } from "@waypoint/shared";
import { Globe, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, PageHeader, TabNav } from "@/components/layout";
import { liveOrigins } from "@/components/tours/tour-labels";
import { ToursBoard } from "@/components/tours/tours-board";
import { Button } from "@/components/ui/button";
import { loadOr404 } from "@/lib/page-data";
import { requirePageUser } from "@/server/auth";
import { getProject } from "@/server/services/projects";
import { listTours } from "@/server/services/tours";
import { getProjectInsights } from "@/server/insights/service";

export const metadata: Metadata = { title: "Tours" };

const FILTERS: { value: TourStatus | undefined; label: string }[] = [
  { value: undefined, label: "All" },
  { value: "DRAFT", label: "Drafts" },
  { value: "PUBLISHED", label: "Published" },
  { value: "ARCHIVED", label: "Archived" },
];

export default async function ToursPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ status?: string }>;
}) {
  const [{ projectId }, sp] = await Promise.all([params, searchParams]);
  const status = TOUR_STATUSES.find((s) => s === sp.status);
  const user = await requirePageUser();
  const [all, insights, project] = await loadOr404(() =>
    Promise.all([
      listTours(user.id, projectId),
      getProjectInsights(user.id, projectId),
      getProject(user.id, projectId),
    ]),
  );
  const tours = status ? all.filter((t) => t.status === status) : all;
  const countOf = (s?: TourStatus) => (s ? all.filter((t) => t.status === s).length : all.length);
  const insightOf = new Map(insights.tours.map((t) => [t.id, t]));
  const base = `/dashboard/projects/${projectId}`;

  return (
    <>
      <PageHeader
        title="Tours"
        description="Grouped by journey: name a tour “Journey · Title” (for example “RFQ 2 · Request a quote”) to place it in a group."
        actions={
          <Button asChild>
            <Link href={`${base}/tours/new`}>
              <Plus aria-hidden /> New tour
            </Link>
          </Button>
        }
      />
      <p className="-mt-2 mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
        <Globe className="size-4" aria-hidden />
        {project.tourOrigins.length ? (
          <>
            Tours show on{" "}
            <span className="font-medium text-foreground">
              {project.tourOrigins.map((o) => o.replace(/^https?:\/\//, "")).join(", ")}
            </span>
          </>
        ) : (
          <span className="font-medium text-foreground">
            Tours are switched off on every website
          </span>
        )}
        <Link href={`${base}/settings#tour-sites`} className="text-primary hover:underline">
          Change
        </Link>
      </p>
      <TabNav
        label="Filter by status"
        current={status ?? "ALL"}
        tabs={FILTERS.map((f) => ({
          key: f.value ?? "ALL",
          label: f.label,
          href: f.value ? `${base}/tours?status=${f.value}` : `${base}/tours`,
          count: countOf(f.value),
        }))}
      />

      {tours.length === 0 ? (
        <EmptyState
          variant="tour"
          title={status ? `No ${status.toLowerCase()} tours` : "No tours yet"}
          description={
            status
              ? "Tours move here when you change their status."
              : "A tour is a sequence of tooltips that guides visitors through your site."
          }
          action={
            status ? (
              <Button variant="outline" asChild>
                <Link href={`${base}/tours`}>Show all tours</Link>
              </Button>
            ) : (
              <Button asChild>
                <Link href={`${base}/tours/new`}>Create a tour</Link>
              </Button>
            )
          }
        />
      ) : (
        <ToursBoard
          base={base}
          sites={liveOrigins(project.tourOrigins)}
          rows={tours.map((t) => ({
            id: t.id,
            name: t.name,
            description: t.description,
            status: t.status,
            startUrl: t.startUrl,
            triggerType: t.triggerType,
            steps: t._count.steps,
            updatedAt: t.updatedAt.toISOString(),
            health: insightOf.get(t.id)?.health ?? null,
            started30d: insightOf.get(t.id)?.started30d ?? 0,
            completed30d: insightOf.get(t.id)?.completed30d ?? 0,
            loginState: t.loginState,
            frequency: t.frequency,
            intervalDays: t.intervalDays,
            device: t.device,
            audience: t.audience,
            priority: t.priority,
          }))}
        />
      )}
    </>
  );
}
