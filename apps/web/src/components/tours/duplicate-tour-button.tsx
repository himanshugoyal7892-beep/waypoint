"use client";

import { Copy, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { ApiClientError, apiFetch } from "@/lib/api-client";

/** Copies the tour and its steps into a new draft, then opens the copy. */
export function DuplicateTourButton({ tourId, toursHref }: { tourId: string; toursHref: string }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = React.useState(false);

  async function duplicate() {
    setBusy(true);
    try {
      const { tour } = await apiFetch<{ tour: { id: string; name: string } }>(
        `/api/admin/v1/tours/${tourId}/duplicate`,
        { method: "POST" },
      );
      toast.success(`Created “${tour.name}” as a draft`);
      router.push(`${toursHref}/${tour.id}`);
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Couldn’t duplicate the tour.");
      setBusy(false);
    }
  }

  return (
    <Button variant="outline" onClick={duplicate} disabled={busy}>
      {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Copy aria-hidden />}
      Duplicate
    </Button>
  );
}
