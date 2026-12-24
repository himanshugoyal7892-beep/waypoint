import { z } from "zod";
import { EVENT_NAMES, STEP_SCOPED_EVENTS } from "../enums";
import { LIMITS, OPAQUE_ID_PATTERN, PUBLIC_KEY_PATTERN, VISITOR_KEY_PATTERN } from "../limits";
import { sanitizeTrackedUrl } from "../url";
import { resourceId } from "./common";

export const publicKeySchema = z.string().regex(PUBLIC_KEY_PATTERN, "Invalid project key.");

const opaqueId = (label: string) => z.string().regex(OPAQUE_ID_PATTERN, `Invalid ${label}.`);

export const analyticsEventSchema = z
  .object({
    clientEventId: opaqueId("clientEventId"),
    tourId: resourceId,
    tourVersion: z.number().int().min(1).max(1_000_000),
    stepId: resourceId.optional(),
    stepOrder: z.number().int().min(1).max(LIMITS.stepsPerTour).optional(),
    anonymousVisitorId: opaqueId("anonymousVisitorId"),
    sessionId: opaqueId("sessionId"),
    eventName: z.enum(EVENT_NAMES),
    // Sanitised to origin + pathname; anything else is rejected.
    currentUrl: z
      .string()
      .max(LIMITS.url)
      .transform((v, ctx) => {
        const clean = sanitizeTrackedUrl(v);
        if (!clean) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "currentUrl must be an absolute http(s) URL.",
          });
          return z.NEVER;
        }
        return clean;
      }),
    /** Client epoch milliseconds. */
    timestamp: z.number().int().positive(),
    errorCode: z
      .string()
      .regex(/^[a-z0-9_]{1,64}$/)
      .optional(),
    /** Hashed visitor key returned by the visits endpoint (not personal data). */
    visitorKey: z.string().regex(VISITOR_KEY_PATTERN).optional(),
    /** A/B test variant the visitor saw. */
    variant: z.enum(["A", "B"]).optional(),
    /** feedback_given: 1 = helpful, -1 = not helpful. */
    value: z.union([z.literal(1), z.literal(-1)]).optional(),
  })
  .strict()
  .superRefine((e, ctx) => {
    if (STEP_SCOPED_EVENTS.has(e.eventName) && (!e.stepId || e.stepOrder === undefined))
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["stepId"],
        message: `${e.eventName} requires stepId and stepOrder.`,
      });
    if ((e.value !== undefined) !== (e.eventName === "feedback_given"))
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["value"],
        message: "value is required on feedback_given and only allowed there.",
      });
    if (e.errorCode && e.eventName !== "element_not_found" && e.eventName !== "tour_error")
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["errorCode"],
        message: "errorCode is only allowed on error events.",
      });
  });
export type AnalyticsEventInput = z.infer<typeof analyticsEventSchema>;

export const analyticsBatchSchema = z
  .object({
    projectKey: publicKeySchema,
    events: z.array(analyticsEventSchema).min(1).max(LIMITS.eventsPerBatch),
  })
  .strict();
export type AnalyticsBatchInput = z.infer<typeof analyticsBatchSchema>;

/** Goals reached on the site: only the data layer event's name, never its data. */
export const goalEventSchema = z
  .object({
    clientEventId: opaqueId("clientEventId"),
    name: z.string().regex(/^[A-Za-z][\w.-]{0,63}$/, "Invalid goal name."),
    anonymousVisitorId: opaqueId("anonymousVisitorId"),
    sessionId: opaqueId("sessionId"),
    visitorKey: z.string().regex(VISITOR_KEY_PATTERN).optional(),
    timestamp: z.number().int().positive(),
  })
  .strict();
export type GoalEventInput = z.infer<typeof goalEventSchema>;

export const goalBatchSchema = z
  .object({
    projectKey: publicKeySchema,
    goals: z.array(goalEventSchema).min(1).max(LIMITS.eventsPerBatch),
  })
  .strict();

export const publicToursQuerySchema = z.object({
  path: z
    .string({ required_error: "path is required." })
    .max(LIMITS.url)
    .refine(
      (p) => p.startsWith("/") && !p.includes("?") && !p.includes("#"),
      "path must be a pathname.",
    ),
});

/** Body of POST /api/public/v1/visits (sent as text/plain, like analytics). */
export const visitRequestSchema = z
  .object({
    projectKey: publicKeySchema,
    visitorId: opaqueId("visitorId"),
    /** The site's own user id, read by the SDK or passed to ProductTour.identify(). Hashed on arrival. */
    userId: z
      .string()
      .transform((s) => s.trim())
      .pipe(z.string().min(1).max(200))
      .optional(),
    signedUpAt: z
      .string()
      .max(40)
      .optional()
      .transform((s, ctx) => {
        if (!s) return undefined;
        const d = new Date(s);
        if (Number.isNaN(d.getTime()) || d.getTime() > Date.now() + 86_400_000) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: "signedUpAt must be a past date." });
          return z.NEVER;
        }
        return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
      }),
  })
  .strict();
export type VisitRequest = z.infer<typeof visitRequestSchema>;
