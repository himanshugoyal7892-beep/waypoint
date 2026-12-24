"use client";

import { Loader2, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiClientError, apiFetch } from "@/lib/api-client";

/**
 * Find a logged-in partner by the site's own id (customer code). Sent in a POST body, hashed on
 * the server with the project's salt and discarded, so it never appears in a URL or is stored.
 */
export function FindPartner({ projectId, idName }: { projectId: string; idName: string }) {
  const router = useRouter();
  const [value, setValue] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!value.trim()) return;
    setBusy(true);
    setMessage(null);
    try {
      const { visitor } = await apiFetch<{ visitor: { visitorKey: string } | null }>(
        `/api/admin/v1/projects/${projectId}/visitors/lookup`,
        { method: "POST", body: { userId: value } },
      );
      if (visitor) {
        setValue("");
        router.push(`/dashboard/projects/${projectId}/analytics/visitors/${visitor.visitorKey}`);
      } else {
        setMessage(
          "No visits from that partner yet. They appear once they visit the site while logged in.",
        );
      }
    } catch (err) {
      setMessage(err instanceof ApiClientError ? err.message : "Couldn't search. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-2" autoComplete="off">
      <label htmlFor="find-partner" className="text-sm font-medium">
        Find a partner by {idName}
      </label>
      <div className="flex gap-2">
        <Input
          id="find-partner"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={`Enter a ${idName}`}
          className="font-mono"
          aria-describedby="find-partner-hint"
          spellCheck={false}
        />
        <Button type="submit" variant="outline" disabled={busy || !value.trim()}>
          {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Search aria-hidden />}
          Find
        </Button>
      </div>
      <p id="find-partner-hint" className="text-xs text-muted-foreground">
        Waypoint only stores a scrambled form of the {idName}. What you type is used to find the
        partner and not kept.
      </p>
      {message && (
        <p role="status" className="text-sm text-muted-foreground">
          {message}
        </p>
      )}
    </form>
  );
}
