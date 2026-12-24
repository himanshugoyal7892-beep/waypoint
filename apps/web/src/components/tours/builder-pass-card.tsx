"use client";

import { PRODUCT, type BuilderPassResponse, type KeptBuilderSession } from "@waypoint/shared";
import { ExternalLink, Loader2, MousePointerClick } from "lucide-react";
import * as React from "react";
import { CopyButton } from "@/components/common";
import { Field, FormError, controlProps } from "@/components/field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { formatDate } from "@/lib/utils";

function codeFromLaunchUrl(launchUrl: string): string {
  try {
    return (
      new URLSearchParams(new URL(launchUrl).hash.slice(1)).get(PRODUCT.sdk.builderPassHashParam) ??
      ""
    );
  } catch {
    return "";
  }
}

const host = (o: string) => o.replace(/^https?:\/\//, "");

/**
 * Opens the visual builder on the customer's site in one click: the site already loads the
 * Waypoint script (e.g. through Google Tag Manager), which picks up the one-time pass from the
 * link. "Keep it on" lets the builder stay signed in on that site, in that browser, for 30
 * days, with a small Waypoint button to open it on any page. The code + bookmark way remains
 * for pages that don't load the script.
 */
export function BuilderPassCard({
  projectId,
  projectKey,
  tourId,
  defaultUrl,
}: {
  projectId: string;
  projectKey: string;
  tourId: string;
  defaultUrl: string;
}) {
  const [targetUrl, setTargetUrl] = React.useState(defaultUrl);
  const [mode, setMode] = React.useState<"BUILD" | "PREVIEW">("BUILD");
  const [keepOn, setKeepOn] = React.useState(true);
  const [pass, setPass] = React.useState<BuilderPassResponse | null>(null);
  const [opened, setOpened] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [fieldError, setFieldError] = React.useState<string | undefined>();
  const [busy, setBusy] = React.useState(false);
  const [kept, setKept] = React.useState<KeptBuilderSession[] | null>(null);
  const code = pass ? codeFromLaunchUrl(pass.launchUrl) : "";

  const loadKept = React.useCallback(async () => {
    try {
      const { builderSessions } = await apiFetch<{ builderSessions: KeptBuilderSession[] }>(
        `/api/admin/v1/projects/${projectId}/builder-sessions`,
      );
      setKept(builderSessions);
    } catch {
      setKept([]);
    }
  }, [projectId]);

  React.useEffect(() => {
    void loadKept();
    // A builder opened in another tab is redeemed there; refresh the list when we come back.
    const onFocus = () => void loadKept();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [loadKept]);

  async function open(e: React.FormEvent) {
    e.preventDefault();
    // Open the tab now, while the click still counts, so pop-up blockers allow it.
    const tab = window.open("about:blank", "_blank");
    setBusy(true);
    setError(null);
    setFieldError(undefined);
    setOpened(false);
    try {
      const { builderSession } = await apiFetch<{ builderSession: BuilderPassResponse }>(
        `/api/admin/v1/projects/${projectId}/builder-sessions`,
        { method: "POST", body: { mode, tourId, targetUrl, keepOn } },
      );
      setPass(builderSession);
      if (tab) {
        tab.opener = null;
        tab.location.href = builderSession.launchUrl;
        setOpened(true);
      }
    } catch (err) {
      tab?.close();
      if (err instanceof ApiClientError) {
        setError(err.message);
        setFieldError(err.fieldErrors().targetUrl);
      } else setError("Couldn't open the builder.");
    } finally {
      setBusy(false);
    }
  }

  async function turnOff(id: string) {
    try {
      await apiFetch(`/api/admin/v1/builder-sessions/${id}`, { method: "DELETE" });
      if (pass?.id === id) setPass(null);
      await loadKept();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Couldn't switch the builder off.");
    }
  }

  return (
    <Card id="builder">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MousePointerClick className="size-4" aria-hidden /> Visual builder
        </CardTitle>
        <CardDescription>
          Build steps by clicking elements on your website. The builder opens on the page below,
          already signed in.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <form onSubmit={open} noValidate className="space-y-4">
          <Field
            id="builder-url"
            label="Website page"
            error={fieldError}
            hint="Must be on one of the project's allowed websites."
          >
            <Input
              {...controlProps("builder-url", fieldError, "hint")}
              type="url"
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              className="font-mono"
            />
          </Field>
          <Switch
            id="builder-keep-on"
            checked={keepOn}
            onCheckedChange={setKeepOn}
            label="Keep the builder on in this browser"
            hint="For 30 days, a small Waypoint button on the website opens the builder on any page, even after a reload. Only this browser sees it. You can switch it off here or in the builder."
          />
          <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
            <Field id="builder-mode" label="Access">
              <Select
                {...controlProps("builder-mode")}
                value={mode}
                onChange={(e) => setMode(e.target.value as "BUILD" | "PREVIEW")}
              >
                <option value="BUILD">Edit</option>
                <option value="PREVIEW">Preview only</option>
              </Select>
            </Field>
            <Button type="submit" disabled={busy}>
              {busy ? (
                <Loader2 className="animate-spin" aria-hidden />
              ) : (
                <ExternalLink aria-hidden />
              )}
              Open visual builder
            </Button>
          </div>
        </form>
        <FormError message={error} />

        {pass && (
          <div className="space-y-2 rounded-md border border-border bg-muted/40 p-4 text-sm">
            <p className="font-medium">
              {opened ? "The builder opened in a new tab." : "Your browser blocked the new tab."}{" "}
              <a
                href={pass.launchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline"
              >
                {opened ? "Open it again" : "Open the builder"}
              </a>
            </p>
            <p className="text-muted-foreground">
              {pass.keepOn
                ? `It stays on in that browser until ${formatDate(pass.expiresAt)}.`
                : `The link works once, until ${formatDate(pass.expiresAt)}.`}
            </p>
            {code && (
              <details className="pt-1">
                <summary className="cursor-pointer text-muted-foreground">
                  Page doesn&apos;t load the Waypoint script? Use a builder code
                </summary>
                <div className="mt-2 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="break-all rounded bg-background px-2 py-1 text-xs">
                      {code}
                    </code>
                    <CopyButton value={code} label="Copy code" />
                  </div>
                  <ol className="list-decimal space-y-1 pl-5">
                    <li>Open the website page.</li>
                    <li>
                      Click your <strong>Waypoint builder</strong> bookmark (
                      <a
                        href={`/sdk/preview.html?key=${encodeURIComponent(projectKey)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary underline"
                      >
                        get it here
                      </a>
                      ).
                    </li>
                    <li>Paste the code and click Connect. It works once.</li>
                  </ol>
                </div>
              </details>
            )}
          </div>
        )}

        {kept && kept.length > 0 && (
          <div className="space-y-2">
            <p className="text-sm font-medium">Builder is on in</p>
            <ul className="divide-y divide-border rounded-md border border-border">
              {kept.map((k) => (
                <li key={k.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3 text-sm">
                  <span className="font-mono">{host(k.targetOrigin)}</span>
                  <span className="text-muted-foreground">
                    {k.mode === "PREVIEW" ? "Preview only · " : ""}
                    {k.lastUsedAt ? `used ${formatDate(k.lastUsedAt)}` : "not used yet"} · until{" "}
                    {formatDate(k.expiresAt)}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="ml-auto"
                    onClick={() => void turnOff(k.id)}
                  >
                    Turn off
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
