import "server-only";
import { db } from "../db";
import { ownTour } from "../ownership";

/** A/B test and "Was this helpful?" results for one tour over the last `days` days. */
export async function getTourExperiments(userId: string, tourId: string, days: number) {
  await ownTour(userId, tourId, "view");
  const since = new Date(Date.now() - days * 86_400_000);
  const [variants, feedback] = await Promise.all([
    db.$queryRaw<{ variant: string; started: number; completed: number }[]>`
      SELECT "variant",
             count(*) FILTER (WHERE "eventName" = 'tour_started')::int AS started,
             count(*) FILTER (WHERE "eventName" = 'tour_completed')::int AS completed
      FROM "AnalyticsEvent"
      WHERE "tourId" = ${tourId} AND "occurredAt" >= ${since} AND "variant" IS NOT NULL
      GROUP BY 1`,
    db.$queryRaw<{ value: number; n: number }[]>`
      SELECT "value", count(*)::int AS n
      FROM "AnalyticsEvent"
      WHERE "tourId" = ${tourId} AND "occurredAt" >= ${since}
        AND "eventName" = 'feedback_given' AND "value" IS NOT NULL
      GROUP BY 1`,
  ]);
  const v = (k: "A" | "B") => {
    const r = variants.find((x) => x.variant === k);
    const started = r?.started ?? 0;
    const completed = r?.completed ?? 0;
    return { started, completed, rate: started ? completed / started : 0 };
  };
  const A = v("A");
  const B = v("B");
  const enough = A.started >= 30 && B.started >= 30;
  const winner: "A" | "B" | "tie" | null = !enough
    ? null
    : Math.abs(A.rate - B.rate) < 0.03
      ? "tie"
      : A.rate > B.rate
        ? "A"
        : "B";
  const helpful = feedback.find((f) => f.value === 1)?.n ?? 0;
  const notHelpful = feedback.find((f) => f.value === -1)?.n ?? 0;
  return { ab: { A, B, enough, winner }, feedback: { helpful, notHelpful } };
}
