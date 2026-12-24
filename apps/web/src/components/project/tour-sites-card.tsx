"use client";

import { Globe } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { FormError } from "@/components/field";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { ApiClientError, apiFetch } from "@/lib/api-client";

const host = (o: string) => o.replace(/^https?:\/\//, "");
const isLocal = (o: string) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(o);

/**
 * "Where tours show": one switch per allowed website. Tours only start on the websites that
 * are on; the builder and preview keep working on every allowed website. Saves on each switch.
 */
export function TourSitesCard({
  projectId,
  allowedOrigins,
  tourOrigins,
}: {
  projectId: string;
  allowedOrigins: string[];
  tourOrigins: string[];
}) {
  const router = useRouter();
  const [on, setOn] = React.useState<string[]>(tourOrigins);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState<string | null>(null);

  React.useEffect(() => setOn(tourOrigins), [tourOrigins]);

  async function toggle(origin: string, value: boolean) {
    const next = value ? [...on, origin] : on.filter((o) => o !== origin);
    const before = on;
    setOn(next);
    setBusy(origin);
    setError(null);
    setSaved(null);
    try {
      await apiFetch(`/api/admin/v1/projects/${projectId}`, {
        method: "PATCH",
        body: { tourOrigins: next },
      });
      setSaved(
        value ? `Tours now show on ${host(origin)}.` : `Tours no longer show on ${host(origin)}.`,
      );
      router.refresh();
    } catch (err) {
      setOn(before);
      setError(err instanceof ApiClientError ? err.message : "Couldn't save. Try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card id="tour-sites">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Globe className="size-4" aria-hidden /> Where tours show
        </CardTitle>
        <CardDescription>
          Tours start only on the websites switched on here. Turn a website off to stop its tours
          straight away, without changing the tag or the tours. The visual builder and preview still
          work on every allowed website.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {allowedOrigins.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Add an allowed origin in the project settings first.
          </p>
        ) : (
          allowedOrigins.map((origin, i) => {
            const checked = on.includes(origin);
            return (
              <Switch
                key={origin}
                id={`tour-site-${i}`}
                checked={checked}
                disabled={busy !== null}
                onCheckedChange={(v) => void toggle(origin, v)}
                label={<span className="font-mono">{host(origin)}</span>}
                hint={
                  checked
                    ? "Tours show here."
                    : isLocal(origin)
                      ? "Off. Local development only."
                      : "Off. Visitors see no tours here."
                }
              />
            );
          })
        )}
        {on.length === 0 && allowedOrigins.length > 0 && (
          <p className="rounded-md border border-warning-border bg-warning-soft p-3 text-sm text-warning">
            Tours are off on every website.
          </p>
        )}
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          {saved}
        </p>
        <FormError message={error} />
      </CardContent>
    </Card>
  );
}
