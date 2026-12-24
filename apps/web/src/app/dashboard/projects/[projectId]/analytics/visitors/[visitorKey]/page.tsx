import {
  Download,
  ThumbsUp,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  FileText,
  Play,
  SkipForward,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CopyButton } from "@/components/common";
import { EmptyState, PageHeader, StatCard } from "@/components/layout";
import { LocalTime } from "@/components/local-time";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { JourneyEvent, TourOutcomeKind } from "@/server/analytics/journey";
import { getVisitorJourney } from "@/server/analytics/visitors";
import { requirePageUser } from "@/server/auth";

export const metadata: Metadata = { title: "Visitor journey" };

const EVENT: Record<
  JourneyEvent["eventName"],
  { label: string; icon: React.ReactNode; tone: string }
> = {
  tour_started: { label: "Started", icon: <Play />, tone: "text-primary" },
  step_viewed: { label: "Saw step", icon: <Eye />, tone: "text-muted-foreground" },
  next_clicked: { label: "Next", icon: <ArrowRight />, tone: "text-muted-foreground" },
  back_clicked: { label: "Back", icon: <ArrowLeft />, tone: "text-muted-foreground" },
  tour_skipped: { label: "Skipped", icon: <SkipForward />, tone: "text-warning" },
  tour_completed: { label: "Finished", icon: <CheckCircle2 />, tone: "text-success" },
  element_not_found: {
    label: "Element not found",
    icon: <AlertTriangle />,
    tone: "text-destructive",
  },
  tour_error: { label: "Error", icon: <AlertTriangle />, tone: "text-destructive" },
  feedback_given: {
    label: "Answered “Was this helpful?”",
    icon: <ThumbsUp />,
    tone: "text-primary",
  },
};

const OUTCOME: Record<TourOutcomeKind, { label: string; className: string }> = {
  finished: { label: "Finished", className: "bg-success-soft text-success" },
  skipped: { label: "Skipped", className: "bg-warning-soft text-warning" },
  left: { label: "Left part-way", className: "bg-muted text-muted-foreground" },
  problem: { label: "Hit a problem", className: "bg-destructive-soft text-destructive" },
};

function stepText(e: JourneyEvent) {
  if (!e.stepOrder) return null;
  const n = e.totalSteps ? `Step ${e.stepOrder} of ${e.totalSteps}` : `Step ${e.stepOrder}`;
  return e.stepTitle ? `${n} · ${e.stepTitle}` : n;
}

function minutes(from: string, to: string) {
  const m = Math.round((Date.parse(to) - Date.parse(from)) / 60000);
  return m < 1 ? "under a minute" : `${m} min`;
}

export default async function VisitorJourneyPage({
  params,
}: {
  params: Promise<{ projectId: string; visitorKey: string }>;
}) {
  const { projectId, visitorKey } = await params;
  const user = await requirePageUser();
  const j = await getVisitorJourney(user.id, projectId, visitorKey).catch(() => null);
  if (!j) notFound();
  const base = `/dashboard/projects/${projectId}`;
  const finished = j.tours.filter((t) => t.outcome === "finished").length;
  const events = j.visits.reduce((n, v) => n + v.events.length, 0);

  return (
    <>
      <PageHeader
        title={j.label}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-xs",
                j.identified ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
              )}
            >
              {j.identified ? "Logged-in partner" : "Anonymous visitor"}
            </span>
            <span>
              First seen <LocalTime iso={j.firstSeenAt} style="date" /> · last seen{" "}
              <LocalTime iso={j.lastSeenAt} />
            </span>
            <CopyButton value={j.key.slice(0, 8)} label="Copy visitor ID" />
          </span>
        }
        breadcrumbs={[
          { href: base, label: "Project" },
          { href: `${base}/analytics`, label: "Analytics" },
          { href: `${base}/analytics/visitors`, label: "Visitors" },
          { href: `${base}/analytics/visitors/${j.key}`, label: j.label },
        ]}
        actions={
          <a
            href={`/api/admin/v1/projects/${projectId}/visitors/${j.key}/export`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-sm hover:bg-muted"
          >
            <Download className="size-4" aria-hidden /> Export CSV
          </a>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Visits" value={j.visitCount} hint="All time" />
        <StatCard
          label="Tours seen"
          value={j.tours.length}
          hint={`Last ${j.days} days`}
          tone="slate"
        />
        <StatCard label="Tours finished" value={finished} tone="green" />
        <StatCard
          label="Tour events"
          value={events}
          hint={j.browsers > 1 ? `From ${j.browsers} browsers` : undefined}
          tone="amber"
        />
      </div>

      {j.tours.length === 0 ? (
        <EmptyState
          variant="data"
          title="No tour activity linked to this visitor yet"
          description="Visits are counted, but no tour events were recorded for this visitor in the last 90 days. Tour events are linked to visitors from 24 December 2026."
        />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
          <Card className="self-start">
            <CardHeader>
              <CardTitle>Tours</CardTitle>
              <CardDescription>How each tour ended the last time it ran.</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <ul className="divide-y divide-border">
                {j.tours.map((t) => (
                  <li key={t.tourId} className="space-y-1.5 px-5 py-3">
                    <Link
                      href={`${base}/tours/${t.tourId}/analytics`}
                      className="block text-sm font-medium text-primary hover:underline"
                    >
                      {t.tourName}
                    </Link>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={cn("rounded-full px-2 py-0.5", OUTCOME[t.outcome].className)}
                      >
                        {OUTCOME[t.outcome].label}
                      </span>
                      {t.totalSteps > 0 && (
                        <span className="text-muted-foreground">
                          reached step {Math.min(t.furthestStep, t.totalSteps)} of {t.totalSteps}
                        </span>
                      )}
                      {t.starts > 1 && (
                        <span className="text-muted-foreground">· started {t.starts} times</span>
                      )}
                    </div>
                    {t.totalSteps > 0 && (
                      <div className="flex gap-0.5" aria-hidden>
                        {Array.from({ length: t.totalSteps }, (_, i) => (
                          <span
                            key={i}
                            className={cn(
                              "h-1.5 flex-1 rounded-full",
                              i < t.furthestStep
                                ? t.outcome === "finished"
                                  ? "bg-success"
                                  : "bg-primary"
                                : "bg-muted",
                            )}
                          />
                        ))}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <div className="space-y-4">
            <h2 className="text-sm font-semibold">Journey, newest visit first</h2>
            {j.visits.map((v) => (
              <Card key={v.sessionId}>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">
                    <LocalTime iso={v.startedAt} />
                  </CardTitle>
                  <CardDescription className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span>{minutes(v.startedAt, v.endedAt)}</span>
                    <span aria-hidden>·</span>
                    <FileText className="size-3.5" aria-hidden />
                    <span
                      className="min-w-0 truncate font-mono text-xs"
                      title={v.pages.join(" → ")}
                    >
                      {v.pages.join("  →  ")}
                    </span>
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <ol className="relative space-y-2 border-l border-border pl-5">
                    {v.events.map((e, i) => {
                      const meta = EVENT[e.eventName];
                      const step = stepText(e);
                      return (
                        <li key={i} className="relative text-sm">
                          <span
                            className={cn(
                              "absolute -left-[1.85rem] top-0.5 flex size-5 items-center justify-center rounded-full bg-card [&_svg]:size-3.5",
                              meta.tone,
                            )}
                            aria-hidden
                          >
                            {meta.icon}
                          </span>
                          <div className="flex flex-wrap items-baseline gap-x-2">
                            <LocalTime
                              iso={e.at}
                              style="time"
                              className="w-11 shrink-0 tabular-nums text-xs text-muted-foreground"
                            />
                            <span className={cn("font-medium", meta.tone)}>{meta.label}</span>
                            {(i === 0 ||
                              e.eventName === "tour_started" ||
                              v.events[i - 1]!.tourId !== e.tourId) && (
                              <span className="text-foreground">{e.tourName}</span>
                            )}
                            {step && <span className="text-muted-foreground">{step}</span>}
                          </div>
                          {(i === 0 || v.events[i - 1]!.page !== e.page) && (
                            <div className="ml-[3.25rem] font-mono text-xs text-muted-foreground">
                              {e.page}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </CardContent>
              </Card>
            ))}
            {j.truncated && (
              <p className="text-xs text-muted-foreground">Showing the latest 1,000 events.</p>
            )}
          </div>
        </div>
      )}
    </>
  );
}
