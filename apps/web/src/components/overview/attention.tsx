"use client";

import type { AiReviewResult } from "@waypoint/shared";
import { AlertTriangle, CheckCircle2, Loader2, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { LocalTime } from "@/components/local-time";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ApiClientError, apiFetch } from "@/lib/api-client";

export interface OpenAlert {
  id: string;
  tourId: string;
  tourName: string;
  stepOrder: number;
  stepTitle: string | null;
  count: number;
  lastAt: string;
  notified: boolean;
}

/** Tour steps that keep failing to find their element, with "Mark fixed". */
export function AlertsPanel({
  projectId,
  alerts,
  canEdit,
  hasWebhook,
}: {
  projectId: string;
  alerts: OpenAlert[];
  canEdit: boolean;
  hasWebhook: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);
  if (!alerts.length) return null;
  const base = `/dashboard/projects/${projectId}`;
  return (
    <Card className="mb-6 border-destructive/30">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-destructive">
          <AlertTriangle className="size-4" aria-hidden /> Needs attention
        </CardTitle>
        <CardDescription>
          These steps keep failing to find what they point at, usually because the page changed.
          Open the tour, fix the step&apos;s element with the visual builder, then mark it fixed.
          {!hasWebhook && (
            <>
              {" "}
              <Link href={`${base}/settings#alerts`} className="text-primary hover:underline">
                Get these in Slack or Teams
              </Link>
              .
            </>
          )}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y divide-border">
          {alerts.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 text-sm">
              <Link
                href={`${base}/tours/${a.tourId}`}
                className="font-medium text-primary hover:underline"
              >
                {a.tourName}
              </Link>
              <span className="text-muted-foreground">
                Step {a.stepOrder}
                {a.stepTitle ? ` · ${a.stepTitle}` : ""}: not found {a.count} times, last{" "}
                <LocalTime iso={a.lastAt} />
              </span>
              {canEdit && (
                <Button
                  size="sm"
                  variant="outline"
                  className="ml-auto"
                  disabled={busy === a.id}
                  onClick={async () => {
                    setBusy(a.id);
                    try {
                      await apiFetch(`/api/admin/v1/alerts/${a.id}/resolve`, { method: "POST" });
                      router.refresh();
                    } finally {
                      setBusy(null);
                    }
                  }}
                >
                  <CheckCircle2 aria-hidden /> Mark fixed
                </Button>
              )}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

interface Review {
  tourId: string;
  tourName: string;
  started: number;
  completed: number;
  review: AiReviewResult;
}

/** One-click AI review of the project's weakest tours. */
export function AiReviewAll({ projectId }: { projectId: string }) {
  const [busy, setBusy] = React.useState(false);
  const [reviews, setReviews] = React.useState<Review[] | null>(null);
  const [demo, setDemo] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const base = `/dashboard/projects/${projectId}`;
  async function run() {
    setBusy(true);
    setError(null);
    try {
      const r = await apiFetch<{ reviews: Review[]; demo: boolean }>(
        `/api/admin/v1/projects/${projectId}/ai-review`,
        { method: "POST" },
      );
      setReviews(r.reviews);
      setDemo(r.demo);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "The review didn't finish. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card className="mt-6">
      <CardHeader className="flex-row items-start justify-between gap-4 space-y-0">
        <div className="space-y-1.5">
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="size-4 text-primary" aria-hidden /> AI review of all tours
          </CardTitle>
          <CardDescription>
            Looks at the tours where most visitors leave early (last 30 days) and suggests what to
            change. Run it weekly, or after a site update.
          </CardDescription>
        </div>
        <Button onClick={() => void run()} disabled={busy} className="shrink-0">
          {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Sparkles aria-hidden />}
          {reviews ? "Review again" : "Review my tours"}
        </Button>
      </CardHeader>
      {(reviews || error) && (
        <CardContent className="space-y-4">
          {error && <p className="text-sm text-destructive">{error}</p>}
          {demo && (
            <p className="text-xs text-muted-foreground">
              Demo mode: no AI key is set, so these come from built-in rules.
            </p>
          )}
          {reviews?.length === 0 && (
            <p className="text-sm text-muted-foreground">
              Not enough tour starts yet (each tour needs at least 5 in 30 days).
            </p>
          )}
          {reviews?.map((r) => (
            <div key={r.tourId} className="rounded-lg border border-border p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <Link
                  href={`${base}/tours/${r.tourId}`}
                  className="font-medium text-primary hover:underline"
                >
                  {r.tourName}
                </Link>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {Math.round((r.completed / r.started) * 100)}% finish · {r.started} started
                </span>
              </div>
              <p className="mt-1.5 text-sm">{r.review.summary}</p>
              {r.review.suggestions.slice(0, 2).map((s) => (
                <div key={s.stepId} className="mt-2 rounded-md bg-muted/60 p-2.5 text-sm">
                  <p className="text-xs font-medium text-muted-foreground">
                    Step {s.stepOrder}: {s.why}
                  </p>
                  <p className="mt-1 font-medium">{s.title}</p>
                  <p className="text-muted-foreground">{s.description}</p>
                </div>
              ))}
              <Link
                href={`${base}/tours/${r.tourId}#ai-review`}
                className="mt-2 inline-block text-sm text-primary hover:underline"
              >
                Apply suggestions on the tour page
              </Link>
            </div>
          ))}
        </CardContent>
      )}
    </Card>
  );
}
