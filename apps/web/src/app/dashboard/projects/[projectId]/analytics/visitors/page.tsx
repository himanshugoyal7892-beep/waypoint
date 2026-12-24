import { ChevronRight, Download, Search, UserCheck, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { FindPartner } from "@/components/analytics/find-partner";
import { EmptyState, PageHeader, TabNav } from "@/components/layout";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { loadOr404 } from "@/lib/page-data";
import { cn, formatDate, timeAgo } from "@/lib/utils";
import {
  listVisitors,
  parseIdSearch,
  parseVisitorFilter,
  type VisitorFilter,
} from "@/server/analytics/visitors";
import { requirePageUser } from "@/server/auth";
import { getProject } from "@/server/services/projects";

export const metadata: Metadata = { title: "Visitors" };

export default async function VisitorsPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ who?: string; q?: string; page?: string }>;
}) {
  const [{ projectId }, sp] = await Promise.all([params, searchParams]);
  const user = await requirePageUser();
  const filter = parseVisitorFilter(sp.who);
  const idPrefix = parseIdSearch(sp.q);
  const page = Math.max(1, Number(sp.page) || 1);
  const [project, data] = await Promise.all([
    loadOr404(() => getProject(user.id, projectId)),
    loadOr404(() => listVisitors(user.id, projectId, { filter, idPrefix, page })),
  ]);
  const base = `/dashboard/projects/${projectId}`;
  const idName =
    project.identitySource !== "NONE" && project.identityKey ? project.identityKey : "user id";
  const href = (o: { who?: VisitorFilter; page?: number; q?: string | null }) => {
    const qs = new URLSearchParams();
    const who = o.who ?? filter;
    if (who !== "all") qs.set("who", who);
    const q = o.q === undefined ? idPrefix : o.q;
    if (q) qs.set("q", q);
    if (o.page && o.page > 1) qs.set("page", String(o.page));
    const s = qs.toString();
    return `${base}/analytics/visitors${s ? `?${s}` : ""}`;
  };

  return (
    <>
      <PageHeader
        title="Visitors"
        description="Everyone who visited a page with Waypoint, and what each of them did with your tours. Open a visitor to see their journey."
        breadcrumbs={[
          { href: base, label: "Project" },
          { href: `${base}/analytics`, label: "Analytics" },
          { href: `${base}/analytics/visitors`, label: "Visitors" },
        ]}
        actions={
          <a
            href={`/api/admin/v1/projects/${projectId}/visitors/export`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-sm hover:bg-muted"
          >
            <Download className="size-4" aria-hidden /> Export CSV
          </a>
        }
      />

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardContent className="pt-6">
            <FindPartner projectId={projectId} idName={idName} />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-2 pt-6">
            <form method="get" action={`${base}/analytics/visitors`} className="space-y-2">
              {filter !== "all" && <input type="hidden" name="who" value={filter} />}
              <label htmlFor="visitor-id" className="text-sm font-medium">
                Find a visitor by ID
              </label>
              <div className="flex gap-2">
                <Input
                  id="visitor-id"
                  name="q"
                  defaultValue={idPrefix ?? ""}
                  placeholder="e.g. 3f9a12c4"
                  className="font-mono"
                  spellCheck={false}
                  aria-describedby="visitor-id-hint"
                />
                <button
                  type="submit"
                  className="inline-flex h-9 items-center gap-2 rounded-md border border-border bg-background px-3 text-sm font-medium hover:bg-muted [&_svg]:size-4"
                >
                  <Search aria-hidden /> Find
                </button>
              </div>
              <p id="visitor-id-hint" className="text-xs text-muted-foreground">
                The code after &ldquo;Partner&rdquo; or &ldquo;Visitor&rdquo;, at least 4
                characters.
                {idPrefix && (
                  <>
                    {" "}
                    <Link href={href({ q: null })} className="text-primary hover:underline">
                      Clear search
                    </Link>
                  </>
                )}
              </p>
            </form>
          </CardContent>
        </Card>
      </div>

      <TabNav
        label="Show visitors"
        current={filter}
        tabs={[
          { key: "all", label: "Everyone", href: href({ who: "all" }), icon: <Users /> },
          {
            key: "partners",
            label: "Logged-in partners",
            href: href({ who: "partners" }),
            icon: <UserCheck />,
            count: data.partners,
          },
          { key: "anonymous", label: "Anonymous", href: href({ who: "anonymous" }) },
        ]}
      />

      {data.visitors.length === 0 ? (
        <EmptyState
          variant="data"
          title={idPrefix ? "No visitor with that ID" : "No visitors yet"}
          description={
            idPrefix
              ? "Check the code, or clear the search."
              : "Visitors appear once the Waypoint script runs on your site."
          }
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <ul className="divide-y divide-border">
              {data.visitors.map((v) => (
                <li key={v.key}>
                  <Link
                    href={`${base}/analytics/visitors/${v.key}`}
                    className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3.5 transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
                  >
                    <span className="flex min-w-[11rem] items-center gap-2">
                      <span className="font-mono text-sm font-medium">{v.label}</span>
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-xs",
                          v.identified
                            ? "bg-primary/10 text-primary"
                            : "bg-muted text-muted-foreground",
                        )}
                      >
                        {v.identified ? "Logged in" : "Anonymous"}
                      </span>
                    </span>
                    <span className="min-w-[9rem] text-sm">
                      <span className="block text-muted-foreground text-xs">Last seen</span>
                      <span title={formatDate(v.lastSeenAt)}>{timeAgo(v.lastSeenAt)}</span>
                    </span>
                    <span className="min-w-[5rem] text-sm tabular-nums">
                      <span className="block text-muted-foreground text-xs">Visits</span>
                      {v.visits}
                    </span>
                    <span className="min-w-[10rem] text-sm tabular-nums">
                      <span className="block text-muted-foreground text-xs">Tours</span>
                      {v.toursSeen} seen · {v.toursFinished} finished
                      {v.toursSkipped ? ` · ${v.toursSkipped} skipped` : ""}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
                      {v.lastTour ? (
                        <>
                          <span className="block text-xs">Latest tour</span>
                          <span className="text-foreground">{v.lastTour}</span>
                          {v.lastPage && (
                            <span className="ml-2 font-mono text-xs">{v.lastPage}</span>
                          )}
                        </>
                      ) : (
                        <span className="text-xs">No tour events linked yet</span>
                      )}
                    </span>
                    <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {data.pages > 1 && (
        <nav aria-label="Pages" className="mt-4 flex items-center justify-between text-sm">
          <span className="text-muted-foreground">
            Page {data.page} of {data.pages} · {data.total} visitors
          </span>
          <span className="flex gap-2">
            {data.page > 1 && (
              <Link
                href={href({ page: data.page - 1 })}
                className="rounded-md border border-border px-3 py-1.5 hover:bg-muted"
              >
                Newer
              </Link>
            )}
            {data.page < data.pages && (
              <Link
                href={href({ page: data.page + 1 })}
                className="rounded-md border border-border px-3 py-1.5 hover:bg-muted"
              >
                Older
              </Link>
            )}
          </span>
        </nav>
      )}
    </>
  );
}
