"use client";

import {
  CheckCircle2,
  History,
  Loader2,
  Megaphone,
  MousePointer2,
  Route,
  ShieldCheck,
} from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { FormError } from "@/components/field";
import { LocalTime } from "@/components/local-time";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { cn } from "@/lib/utils";

type Kind = "TOUR" | "BANNER" | "HOTSPOT";
const KINDS: { value: Kind; label: string; text: string; Icon: typeof Route }[] = [
  {
    value: "TOUR",
    label: "Step-by-step tour",
    text: "Tips next to elements, one after another.",
    Icon: Route,
  },
  {
    value: "BANNER",
    label: "Banner",
    text: "A bar across the top of the page with a button. Uses the first step's text.",
    Icon: Megaphone,
  },
  {
    value: "HOTSPOT",
    label: "Hotspot",
    text: "A pulsing dot on one element; the tip opens when clicked. Uses the first step.",
    Icon: MousePointer2,
  },
];

/** What the tour shows, plus the A/B test and the feedback question. */
export function ExperienceCard({
  tourId,
  kind,
  abTest,
  askFeedback,
  readOnly,
}: {
  tourId: string;
  kind: Kind;
  abTest: boolean;
  askFeedback: boolean;
  readOnly?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  async function save(body: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/admin/v1/tours/${tourId}`, { method: "PATCH", body });
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Couldn't save. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card id="type">
      <CardHeader>
        <CardTitle>Type and extras</CardTitle>
        <CardDescription>
          Who sees it, how often and on which pages work the same for every type.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div role="radiogroup" aria-label="Type" className="grid gap-2 sm:grid-cols-3">
          {KINDS.map(({ value, label, text, Icon }) => {
            const on = kind === value;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={busy || readOnly}
                onClick={() => !on && void save({ kind: value })}
                className={cn(
                  "rounded-lg border p-3 text-left transition-colors disabled:opacity-60",
                  on ? "border-primary bg-primary-soft" : "border-border hover:bg-muted",
                )}
              >
                <Icon
                  className={cn("mb-2 size-4", on ? "text-primary" : "text-muted-foreground")}
                  aria-hidden
                />
                <span className="block text-sm font-medium">{label}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{text}</span>
              </button>
            );
          })}
        </div>
        <Switch
          id="tour-abtest"
          checked={abTest}
          disabled={busy || readOnly || kind !== "TOUR"}
          onCheckedChange={(v) => void save({ abTest: v })}
          label="A/B test the wording"
          hint="Each step gets a second version (B). Visitors are split 50/50 and Analytics shows which version more people finish. Write the B text when editing each step."
        />
        <Switch
          id="tour-feedback"
          checked={askFeedback}
          disabled={busy || readOnly || kind === "BANNER"}
          onCheckedChange={(v) => void save({ askFeedback: v })}
          label="Ask “Was this helpful?” at the end"
          hint="Adds Yes / No buttons to the last step. Answers appear in the tour's Analytics and each visitor's journey."
        />
        <FormError message={error} />
      </CardContent>
    </Card>
  );
}

interface Version {
  id: string;
  version: number;
  createdAt: string;
  by: string | null;
  name: string;
  steps: number;
  stepTitles: string[];
}

/** Published versions, newest first, each restorable. */
export function VersionsCard({ tourId, readOnly }: { tourId: string; readOnly?: boolean }) {
  const router = useRouter();
  const [versions, setVersions] = React.useState<Version[] | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(async () => {
    try {
      const r = await apiFetch<{ versions: Version[] }>(`/api/admin/v1/tours/${tourId}/versions`);
      setVersions(r.versions);
    } catch {
      setVersions([]);
    }
  }, [tourId]);
  React.useEffect(() => void load(), [load]);

  async function restore(v: Version) {
    if (
      !window.confirm(
        `Restore version ${v.version}? Its settings and ${v.steps} steps replace the current ones.`,
      )
    )
      return;
    setBusy(v.id);
    setError(null);
    try {
      await apiFetch(`/api/admin/v1/tours/${tourId}/versions/${v.id}/restore`, { method: "POST" });
      setMessage(`Version ${v.version} restored.`);
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Couldn't restore. Try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card id="versions">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <History className="size-4" aria-hidden /> Version history
        </CardTitle>
        <CardDescription>
          Every time the tour is published, Waypoint keeps a copy. Restore one to undo changes.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {versions === null ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : versions.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No published versions yet. The first one is kept when you publish.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {versions.map((v, i) => (
              <li key={v.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm">
                <span className="font-medium">Version {v.version}</span>
                {i === 0 && (
                  <span className="rounded-full bg-success-soft px-2 py-0.5 text-xs text-success">
                    latest
                  </span>
                )}
                <span className="text-muted-foreground">
                  <LocalTime iso={v.createdAt} />
                  {v.by ? ` · ${v.by}` : ""} · {v.steps} steps
                </span>
                {!readOnly && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="ml-auto"
                    disabled={busy !== null}
                    onClick={() => void restore(v)}
                  >
                    {busy === v.id && <Loader2 className="animate-spin" aria-hidden />} Restore
                  </Button>
                )}
                <details className="basis-full text-xs text-muted-foreground">
                  <summary className="cursor-pointer">Steps</summary>
                  <ol className="mt-1 list-decimal pl-5">
                    {v.stepTitles.map((t, j) => (
                      <li key={j}>{t || "(no title)"}</li>
                    ))}
                  </ol>
                </details>
              </li>
            ))}
          </ul>
        )}
        {message && (
          <p role="status" className="mt-2 text-sm text-success">
            {message}
          </p>
        )}
        <FormError message={error} />
      </CardContent>
    </Card>
  );
}

/** Review and approval, when the project asks for it before publishing. */
export function ApprovalPanel({
  tourId,
  reviewRequestedAt,
  approvedAt,
  requestedByMe,
  readOnly,
}: {
  tourId: string;
  reviewRequestedAt: string | null;
  approvedAt: string | null;
  requestedByMe: boolean;
  readOnly?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  async function act(action: "request-review" | "approve") {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/admin/v1/tours/${tourId}/${action}`, { method: "POST" });
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Couldn't save. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-4 space-y-2 border-t border-border pt-4 text-sm">
      <p className="flex items-center gap-2 font-medium">
        <ShieldCheck className="size-4 text-primary" aria-hidden /> Approval
      </p>
      {approvedAt ? (
        <p className="flex items-center gap-1.5 text-success">
          <CheckCircle2 className="size-4" aria-hidden /> Approved <LocalTime iso={approvedAt} />.
          It can be published.
        </p>
      ) : reviewRequestedAt ? (
        <p className="text-muted-foreground">
          Review asked for <LocalTime iso={reviewRequestedAt} />.{" "}
          {requestedByMe ? "Someone else in the team needs to approve it." : "You can approve it."}
        </p>
      ) : (
        <p className="text-muted-foreground">
          This project needs another member to approve a tour before it&apos;s published.
        </p>
      )}
      {!readOnly && !approvedAt && (
        <div className="flex gap-2">
          {!reviewRequestedAt && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => void act("request-review")}
            >
              Ask for a review
            </Button>
          )}
          {reviewRequestedAt && !requestedByMe && (
            <Button size="sm" disabled={busy} onClick={() => void act("approve")}>
              Approve
            </Button>
          )}
        </div>
      )}
      <FormError message={error} />
    </div>
  );
}
