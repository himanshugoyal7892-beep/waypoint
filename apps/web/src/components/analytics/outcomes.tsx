import { FlaskConical, Target, ThumbsDown, ThumbsUp } from "lucide-react";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const pct = (n: number) => `${Math.round(n * 100)}%`;

export interface GoalRow {
  tourId: string;
  goal: string;
  finished: number;
  finishedReached: number;
  others: number;
  othersReached: number;
  lift: number | null;
}

function liftText(l: number | null) {
  if (l === null) return "Not enough visitors yet";
  if (!Number.isFinite(l)) return "Only tour finishers reached it";
  if (l >= 1.05) return `${l.toFixed(1)}× more likely after finishing`;
  if (l <= 0.95) return `${l.toFixed(1)}× as likely: the tour may get in the way`;
  return "About the same either way";
}

/** A/B wording test results for one tour. */
export function AbTestCard({
  ab,
}: {
  ab: {
    A: { started: number; completed: number; rate: number };
    B: { started: number; completed: number; rate: number };
    enough: boolean;
    winner: "A" | "B" | "tie" | null;
  };
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FlaskConical className="size-4" aria-hidden /> A/B test
        </CardTitle>
        <CardDescription>
          Visitors are split in half. Version B uses the B text you wrote on each step.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          {(["A", "B"] as const).map((k) => {
            const v = ab[k];
            const won = ab.winner === k;
            return (
              <div
                key={k}
                className={cn(
                  "rounded-lg border p-4",
                  won ? "border-success bg-success-soft" : "border-border",
                )}
              >
                <p className="text-sm font-medium">
                  Version {k}
                  {won && <span className="ml-2 text-xs text-success">finishes more</span>}
                </p>
                <p className="mt-1 text-2xl font-semibold tabular-nums">{pct(v.rate)}</p>
                <p className="text-xs text-muted-foreground">
                  {v.completed} of {v.started} starts finished
                </p>
              </div>
            );
          })}
        </div>
        <p className="text-sm text-muted-foreground">
          {!ab.enough
            ? "Waypoint names a winner once each version has at least 30 starts."
            : ab.winner === "tie"
              ? "Both versions finish within 3 points of each other: no clear winner."
              : `Version ${ab.winner} finishes more often. Copy its text into the main fields and turn the test off to show it to everyone.`}
        </p>
      </CardContent>
    </Card>
  );
}

/** "Was this helpful?" answers for one tour. */
export function FeedbackCard({ helpful, notHelpful }: { helpful: number; notHelpful: number }) {
  const total = helpful + notHelpful;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Was this helpful?</CardTitle>
        <CardDescription>Answers from the last step of the tour.</CardDescription>
      </CardHeader>
      <CardContent>
        {total === 0 ? (
          <p className="text-sm text-muted-foreground">No answers yet.</p>
        ) : (
          <div className="flex flex-wrap items-center gap-6">
            <p className="flex items-center gap-2 text-sm">
              <ThumbsUp className="size-4 text-success" aria-hidden />
              <span className="text-2xl font-semibold tabular-nums">{helpful}</span> yes
            </p>
            <p className="flex items-center gap-2 text-sm">
              <ThumbsDown className="size-4 text-destructive" aria-hidden />
              <span className="text-2xl font-semibold tabular-nums">{notHelpful}</span> no
            </p>
            <p className="text-sm text-muted-foreground">{pct(helpful / total)} found it helpful</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** Goals reached by visitors who finished a tour, compared with those who didn't. */
export function GoalImpactCard({
  rows,
  tourNames,
  settingsHref,
  hasGoals,
}: {
  rows: GoalRow[];
  /** When given, each row shows its tour's name (project view). */
  tourNames?: Map<string, string>;
  settingsHref: string;
  hasGoals: boolean;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Target className="size-4" aria-hidden /> Results
        </CardTitle>
        <CardDescription>
          Did tours lead to the actions you care about? Compares visitors who finished with those
          who started and left, over the 24 hours after they started.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!hasGoals ? (
          <p className="text-sm text-muted-foreground">
            No goals yet.{" "}
            <Link href={settingsHref} className="text-primary underline-offset-2 hover:underline">
              Add goals in Settings
            </Link>{" "}
            (for example rfq_submitted) to see whether tours lead to them.
          </p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No tour starts in this period yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Goals reached after tours</caption>
              <thead className="border-b border-border text-left text-xs text-muted-foreground">
                <tr>
                  {tourNames && (
                    <th scope="col" className="py-2 pr-3 font-medium">
                      Tour
                    </th>
                  )}
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Goal
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">
                    Finished
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">
                    Left early
                  </th>
                  <th scope="col" className="py-2 font-medium">
                    What it means
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((r) => (
                  <tr key={`${r.tourId}:${r.goal}`}>
                    {tourNames && (
                      <td className="py-2.5 pr-3">{tourNames.get(r.tourId) ?? "Deleted tour"}</td>
                    )}
                    <td className="py-2.5 pr-3 font-mono text-xs">{r.goal}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">
                      {r.finishedReached}/{r.finished}
                    </td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">
                      {r.othersReached}/{r.others}
                    </td>
                    <td
                      className={cn(
                        "py-2.5",
                        r.lift !== null && r.lift >= 1.05 && "text-success",
                        r.lift !== null && r.lift <= 0.95 && "text-warning",
                      )}
                    >
                      {liftText(r.lift)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
