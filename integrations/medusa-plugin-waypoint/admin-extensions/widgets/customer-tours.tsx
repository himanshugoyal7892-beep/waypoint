import { defineWidgetConfig } from "@medusajs/admin-sdk";
import type { AdminCustomer, DetailWidgetProps } from "@medusajs/framework/types";
import { Container, Heading, Skeleton, StatusBadge, Text } from "@medusajs/ui";
import { useEffect, useState } from "react";
import { ago, errorText } from "../lib/format";
import { NotConfigured } from "../lib/not-configured";
import { sdk, type WaypointCustomerTours } from "../lib/sdk";

type Response =
  | { configured: false; missing: string[] }
  | { configured: true; field: string; history: WaypointCustomerTours | null };

const RESULT = {
  completed: { color: "green", label: "Finished" },
  skipped: { color: "orange", label: "Skipped" },
  in_progress: { color: "blue", label: "Started" },
} as const;

/** Customer page: which product tours this customer has seen, finished or skipped. */
const CustomerToursWidget = ({ data: customer }: DetailWidgetProps<AdminCustomer>) => {
  const [data, setData] = useState<Response | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    sdk.client
      .fetch<Response>(`/admin/waypoint/customers/${customer.id}/tours`)
      .then(setData)
      .catch((e) => setError(errorText(e)));
  }, [customer.id]);

  const history = data?.configured ? data.history : null;

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <Heading level="h2">Product tours</Heading>
        {history?.profile && (
          <Text size="xsmall" className="text-ui-fg-subtle">
            {history.profile.visits} {history.profile.visits === 1 ? "visit" : "visits"} · last seen{" "}
            {ago(history.profile.lastSeenAt)}
          </Text>
        )}
      </div>
      {!data && !error && (
        <div className="px-6 py-4">
          <Skeleton className="h-10 w-full" />
        </div>
      )}
      {error && (
        <Text size="small" className="px-6 py-4 text-ui-fg-error">
          {error}
        </Text>
      )}
      {data && !data.configured && <NotConfigured missing={data.missing} />}
      {data?.configured && !data.history && (
        <Text size="small" className="px-6 py-4 text-ui-fg-subtle">
          This customer has no “{data.field}” value, so Waypoint can't match them.
        </Text>
      )}
      {history && history.tours.length === 0 && (
        <Text size="small" className="px-6 py-4 text-ui-fg-subtle">
          {history.seen
            ? "Visited the storefront but hasn't seen a tour yet."
            : "No storefront visits recorded while logged in."}
        </Text>
      )}
      {history?.tours.map((t) => (
        <div key={t.id} className="flex items-center justify-between gap-x-4 px-6 py-3">
          <div className="flex flex-col">
            <Text size="small" weight="plus">
              {t.name}
            </Text>
            <Text size="xsmall" className="text-ui-fg-subtle">
              Shown {t.shows} {t.shows === 1 ? "time" : "times"} · last {ago(t.lastShownAt)}
            </Text>
          </div>
          <StatusBadge color={RESULT[t.result].color}>{RESULT[t.result].label}</StatusBadge>
        </div>
      ))}
    </Container>
  );
};

export const config = defineWidgetConfig({
  zone: "customer.details.after",
});

export default CustomerToursWidget;
