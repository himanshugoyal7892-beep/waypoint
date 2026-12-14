import { defineRouteConfig } from "@medusajs/admin-sdk";
import { ArrowUpRightOnBox, Sparkles } from "@medusajs/icons";
import {
  Badge,
  Button,
  Container,
  Heading,
  Skeleton,
  StatusBadge,
  Table,
  Text,
  Tooltip,
} from "@medusajs/ui";
import { useEffect, useState } from "react";
import { errorText, num, pct, ago } from "../../lib/format";
import { NotConfigured } from "../../lib/not-configured";
import { sdk, type WaypointSummary, type WaypointTour } from "../../lib/sdk";

type Response =
  | { configured: false; missing: string[] }
  | { configured: true; summary: WaypointSummary };

const STATUS: Record<
  WaypointTour["status"],
  { color: "green" | "orange" | "grey"; label: string }
> = {
  PUBLISHED: { color: "green", label: "Published" },
  DRAFT: { color: "orange", label: "Draft" },
  ARCHIVED: { color: "grey", label: "Archived" },
};

function healthColor(score: number): "green" | "blue" | "orange" | "red" {
  return score >= 85 ? "green" : score >= 70 ? "blue" : score >= 55 ? "orange" : "red";
}

/** Opens a Waypoint page in a new tab (the dashboard has its own sign-in). */
const open = (url: string) => window.open(url, "_blank", "noopener,noreferrer");

const ProductToursPage = () => {
  const [data, setData] = useState<Response | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    sdk.client
      .fetch<Response>("/admin/waypoint/summary")
      .then(setData)
      .catch((e) => setError(errorText(e)));
  }, []);

  const summary = data?.configured ? data.summary : null;

  return (
    <div className="flex flex-col gap-y-3">
      <Container className="divide-y p-0">
        <div className="flex items-center justify-between gap-x-4 px-6 py-4">
          <div>
            <Heading level="h1">Product tours</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              Guided tours on {summary?.project.site || "your storefront"}, built in Waypoint.
            </Text>
          </div>
          {summary && (
            <div className="flex items-center gap-x-2">
              <Button
                size="small"
                variant="secondary"
                onClick={() => open(summary.project.dashboardUrl)}
              >
                <ArrowUpRightOnBox />
                Open Waypoint
              </Button>
              <Button size="small" onClick={() => open(summary.project.newTourUrl)}>
                <Sparkles />
                New tour with AI
              </Button>
            </div>
          )}
        </div>

        {error && (
          <div className="px-6 py-4">
            <Text size="small" className="text-ui-fg-error">
              {error}
            </Text>
          </div>
        )}
        {data && !data.configured && <NotConfigured missing={data.missing} />}

        {!data && !error && (
          <div className="grid grid-cols-2 gap-4 px-6 py-4 md:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        )}

        {summary && (
          <div className="grid grid-cols-2 gap-x-6 gap-y-4 px-6 py-4 md:grid-cols-4">
            <Stat label="Visits, last 30 days" value={num(summary.totals30d.visits)} />
            <Stat
              label="Tours started"
              value={num(summary.totals30d.started)}
              hint={`${num(summary.totals30d.completed)} finished`}
            />
            <Stat label="Completion rate" value={pct(summary.totals30d.completionRate)} />
            <Stat
              label="Live tours"
              value={num(summary.totals30d.liveTours)}
              hint={`of ${summary.tours.length}`}
            />
          </div>
        )}
      </Container>

      {summary && (
        <Container className="p-0">
          <div className="px-6 py-4">
            <Heading level="h2">Tours</Heading>
          </div>
          {summary.tours.length === 0 ? (
            <div className="flex flex-col items-center gap-y-3 px-6 pb-8 pt-2 text-center">
              <Text size="small" className="text-ui-fg-subtle">
                No tours yet. Let AI draft the first one from a page of your storefront.
              </Text>
              <Button size="small" onClick={() => open(summary.project.newTourUrl)}>
                <Sparkles />
                Draft a tour with AI
              </Button>
            </div>
          ) : (
            <Table>
              <Table.Header>
                <Table.Row>
                  <Table.HeaderCell>Tour</Table.HeaderCell>
                  <Table.HeaderCell>Status</Table.HeaderCell>
                  <Table.HeaderCell>Health</Table.HeaderCell>
                  <Table.HeaderCell className="text-right">Steps</Table.HeaderCell>
                  <Table.HeaderCell className="text-right">Started</Table.HeaderCell>
                  <Table.HeaderCell className="text-right">Finished</Table.HeaderCell>
                  <Table.HeaderCell>Updated</Table.HeaderCell>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {summary.tours.map((t) => (
                  <Table.Row
                    key={t.id}
                    className="cursor-pointer"
                    onClick={() => open(t.editUrl)}
                    title="Open in Waypoint"
                  >
                    <Table.Cell>
                      <div className="flex flex-col py-1">
                        <Text size="small" weight="plus">
                          {t.name}
                        </Text>
                        <Text size="xsmall" className="text-ui-fg-subtle">
                          {t.triggerType === "AUTO" ? "Starts automatically" : "Starts from a link"}
                        </Text>
                      </div>
                    </Table.Cell>
                    <Table.Cell>
                      <StatusBadge color={STATUS[t.status].color}>
                        {STATUS[t.status].label}
                      </StatusBadge>
                    </Table.Cell>
                    <Table.Cell>
                      <Tooltip content={t.topTip ?? "Looking good"}>
                        <Badge size="2xsmall" color={healthColor(t.health.score)}>
                          {t.health.grade} · {t.health.score}
                          {t.health.provisional ? "*" : ""}
                        </Badge>
                      </Tooltip>
                    </Table.Cell>
                    <Table.Cell className="text-right">{t.steps}</Table.Cell>
                    <Table.Cell className="text-right">{num(t.started30d)}</Table.Cell>
                    <Table.Cell className="text-right">
                      {num(t.completed30d)}{" "}
                      <span className="text-ui-fg-muted">({pct(t.completionRate)})</span>
                    </Table.Cell>
                    <Table.Cell>{ago(t.updatedAt)}</Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table>
          )}
          <div className="px-6 py-3">
            <Text size="xsmall" className="text-ui-fg-muted">
              Numbers cover the last 30 days. * Health is provisional until a tour has 5 starts.
            </Text>
          </div>
        </Container>
      )}
    </div>
  );
};

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex flex-col gap-y-1">
      <Text size="xsmall" className="text-ui-fg-subtle">
        {label}
      </Text>
      <div className="flex items-baseline gap-x-2">
        <Heading level="h2">{value}</Heading>
        {hint && (
          <Text size="xsmall" className="text-ui-fg-muted">
            {hint}
          </Text>
        )}
      </div>
    </div>
  );
}

export const config = defineRouteConfig({
  label: "Product tours",
  icon: Sparkles,
});

export default ProductToursPage;
