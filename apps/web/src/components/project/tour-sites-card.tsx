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
  until = {},
}: {
  projectId: string;
  allowedOrigins: string[];
  tourOrigins: string[];
  /** End time per website, ISO. */
  until?: Record<string, string>;
}) {
  const router = useRouter();
  const [on, setOn] = React.useState<string[]>(tourOrigins);
  const [ends, setEnds] = React.useState<Record<string, string>>(until);
  React.useEffect(() => setEnds(until), [until]);
  const ended = (o: string) => !!ends[o] && Date.parse(ends[o]!) <= Date.now();

  async function saveEnd(origin: string, iso: string | null) {
    const next = { ...ends };
    if (iso) next[origin] = iso;
    else delete next[origin];
    setBusy(origin);
    setError(null);
    try {
      await apiFetch(`/api/admin/v1/projects/${projectId}`, {
        method: "PATCH",
        body: {
          tourOriginsUntil: Object.fromEntries(Object.entries(next).map(([k, v]) => [k, v])),
        },
      });
      setEnds(next);
      setSaved(
        iso
          ? `Tours on ${host(origin)} stop at ${new Date(iso).toLocaleString()}.`
          : `Tours on ${host(origin)} stay on until you switch them off.`,
      );
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Couldn't save. Try again.");
    } finally {
      setBusy(null);
    }
  }
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState<string | null>(null);

  React.useEffect(() => setOn(tourOrigins), [tourOrigins]);

  async function toggle(origin: string, value: boolean) {
    // Switching on a website whose schedule ended turns it back on without an end time.
    const base = on.filter((o) => !ended(o));
    const next = value
      ? [...base.filter((o) => o !== origin), origin]
      : base.filter((o) => o !== origin);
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
            const checked = on.includes(origin) && !ended(origin);
            const end = ends[origin];
            return (
              <div key={origin} className="space-y-2">
                <Switch
                  id={`tour-site-${i}`}
                  checked={checked}
                  disabled={busy !== null}
                  onCheckedChange={(v) => void toggle(origin, v)}
                  label={<span className="font-mono">{host(origin)}</span>}
                  hint={
                    checked
                      ? end
                        ? `Tours show here until ${new Date(end).toLocaleString()}.`
                        : "Tours show here."
                      : on.includes(origin) && end
                        ? `Off since ${new Date(end).toLocaleString()} (the end time passed).`
                        : isLocal(origin)
                          ? "Off. Local development only."
                          : "Off. Visitors see no tours here."
                  }
                />
                {checked && (
                  <EndTime
                    id={`tour-site-end-${i}`}
                    value={end ?? null}
                    disabled={busy !== null}
                    onSave={(iso) => void saveEnd(origin, iso)}
                  />
                )}
              </div>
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

/** "Turn off at" for a website: a local date and time, or none. */
function EndTime({
  id,
  value,
  disabled,
  onSave,
}: {
  id: string;
  value: string | null;
  disabled: boolean;
  onSave: (iso: string | null) => void;
}) {
  const toLocal = (iso: string) => {
    const d = new Date(iso);
    const p = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  };
  const [v, setV] = React.useState(value ? toLocal(value) : "");
  React.useEffect(() => setV(value ? toLocal(value) : ""), [value]);
  return (
    <div className="ml-12 flex flex-wrap items-center gap-2 text-sm">
      <label htmlFor={id} className="text-muted-foreground">
        Turn off at
      </label>
      <input
        id={id}
        type="datetime-local"
        value={v}
        min={toLocal(new Date().toISOString())}
        onChange={(e) => setV(e.target.value)}
        className="h-8 rounded-md border border-border bg-background px-2 text-sm"
      />
      <button
        type="button"
        disabled={disabled || !v || (value !== null && toLocal(value) === v)}
        onClick={() => onSave(new Date(v).toISOString())}
        className="h-8 rounded-md border border-border px-2.5 font-medium hover:bg-muted disabled:opacity-50"
      >
        Save
      </button>
      {value && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => onSave(null)}
          className="h-8 rounded-md px-2 text-muted-foreground hover:text-foreground"
        >
          Keep on
        </button>
      )}
    </div>
  );
}
