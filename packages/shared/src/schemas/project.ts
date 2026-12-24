import { z } from "zod";
import { IDENTITY_SOURCES, TIP_CORNERS, TIP_FONTS, TIP_PROGRESS, TIP_STYLES } from "../enums";
import { LIMITS } from "../limits";
import { GOAL_EVENT_PATTERN, explainWebhookUrl } from "../growth";
import { explainInvalidOrigin, normalizeOrigin } from "../origins";
import { requiredPlainText } from "./common";

const HOSTNAME =
  /^(localhost|(\d{1,3}\.){3}\d{1,3}|([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63})(:\d{1,5})?$/;

export const domainSchema = z
  .string({ required_error: "Domain is required." })
  .transform((s) =>
    s
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/\/+$/, ""),
  )
  .pipe(
    z
      .string()
      .min(1, "Domain is required.")
      .max(LIMITS.domain, `Domain must be at most ${LIMITS.domain} characters.`)
      .regex(HOSTNAME, "Enter a domain such as shop.example.com or localhost:5173."),
  );

export const originSchema = z
  .string()
  .superRefine((value, ctx) => {
    if (!normalizeOrigin(value))
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: explainInvalidOrigin(value) });
  })
  .transform((v) => normalizeOrigin(v) as string);

export const allowedOriginsSchema = z
  .array(originSchema, { invalid_type_error: "Allowed origins must be a list." })
  .max(LIMITS.allowedOriginsMax, `At most ${LIMITS.allowedOriginsMax} allowed origins.`)
  .transform((list) => [...new Set(list)]);

export const createProjectSchema = z.object({
  name: requiredPlainText(LIMITS.projectName, "Project name"),
  domain: domainSchema,
  // May be empty on create; publishing requires at least one (publish-rules).
  allowedOrigins: allowedOriginsSchema.default([]),
});
export type CreateProjectInput = z.infer<typeof createProjectSchema>;

const IDENTITY_KEY_PATTERNS = {
  // Dot path on window, e.g. userId or app.user.id. Read only; never executed.
  WINDOW: /^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*){0,5}$/,
  DATALAYER: /^[\w.-]{1,100}$/,
  COOKIE: /^[\w.-]{1,100}$/,
} as const;

/** Where the SDK finds the logged-in user's id on the customer's site. */
export const identitySchema = z
  .object({
    identitySource: z.enum(IDENTITY_SOURCES),
    identityKey: z.union([z.string(), z.null()]).transform((v) => (v ?? "").trim() || null),
  })
  .superRefine((v, ctx) => {
    if (v.identitySource === "NONE") return;
    const pattern = IDENTITY_KEY_PATTERNS[v.identitySource];
    if (!v.identityKey || !pattern.test(v.identityKey))
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["identityKey"],
        message:
          v.identitySource === "WINDOW"
            ? "Enter a variable name such as userId or app.user.id."
            : "Enter a field or cookie name (letters, numbers, _ . -).",
      });
  })
  .transform((v) => (v.identitySource === "NONE" ? { ...v, identityKey: null } : v));
export type IdentityInput = z.infer<typeof identitySchema>;

export const updateProjectSchema = createProjectSchema
  .partial()
  .extend({
    /** Websites where tours start; each must also be an allowed origin. */
    tourOrigins: allowedOriginsSchema.optional(),
    identitySource: z.enum(IDENTITY_SOURCES).optional(),
    identityKey: z.union([z.string(), z.null()]).optional(),
    maxAutoToursPerVisit: z
      .union([z.number(), z.string(), z.null()])
      .transform((v, ctx) => {
        if (v === null || v === "") return null;
        const n = Number(v);
        if (!Number.isInteger(n) || n < 1 || n > 10) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Enter a number from 1 to 10, or leave empty.",
          });
          return z.NEVER;
        }
        return n;
      })
      .optional(),
    tipStyle: z.enum(TIP_STYLES).optional(),
    tipCorners: z.enum(TIP_CORNERS).optional(),
    tipProgress: z.enum(TIP_PROGRESS).optional(),
    tipFont: z.enum(TIP_FONTS).optional(),
    tipBackdrop: z.boolean().optional(),
    /** End time per tour website ("<origin>": ISO time, or null to keep it on). */
    tourOriginsUntil: z
      .record(z.string(), z.union([z.string().datetime({ offset: true }), z.null()]))
      .refine((r) => Object.keys(r).length <= LIMITS.allowedOriginsMax, "Too many websites.")
      .transform((r) =>
        Object.fromEntries(
          Object.entries(r).flatMap(([k, v]) => {
            const o = normalizeOrigin(k);
            return o && v ? [[o, new Date(v).toISOString()]] : [];
          }),
        ),
      )
      .optional(),
    alertWebhookUrl: z
      .union([z.string(), z.null()])
      .transform((v, ctx) => {
        const s = (v ?? "").trim();
        if (!s) return null;
        const problem = s.length > 500 ? "The address is too long." : explainWebhookUrl(s);
        if (problem) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: problem });
          return z.NEVER;
        }
        return s;
      })
      .optional(),
    helpButton: z.boolean().optional(),
    ga4Forward: z.boolean().optional(),
    requireApproval: z.boolean().optional(),
    goalEvents: z
      .array(
        z.string().trim().regex(GOAL_EVENT_PATTERN, "Use the event's name, such as add_to_quote."),
      )
      .max(10, "At most 10 goals.")
      .transform((l) => [...new Set(l)])
      .optional(),
    checklistTitle: z
      .union([z.string(), z.null()])
      .transform((v) => (v ?? "").trim().slice(0, 60) || null)
      .optional(),
    checklistItems: z
      .array(
        z.object({
          label: z.string().trim().min(1, "Give each item a label.").max(80),
          goal: z.string().trim().regex(GOAL_EVENT_PATTERN, "Pick a goal event."),
        }),
      )
      .max(8, "At most 8 checklist items.")
      .optional(),
    themeColor: z
      .union([z.string(), z.null()])
      .transform((v, ctx) => {
        const s = (v ?? "").trim();
        if (!s) return null;
        if (!/^#[0-9a-fA-F]{6}$/.test(s)) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Use a colour like #3B4FD8." });
          return z.NEVER;
        }
        return s.toUpperCase();
      })
      .optional(),
  })
  .refine((v) => Object.keys(v).length > 0, "Provide at least one field to update.")
  .superRefine((v, ctx) => {
    if (v.identitySource === undefined && v.identityKey === undefined) return;
    const r = identitySchema.safeParse({
      identitySource: v.identitySource ?? "NONE",
      identityKey: v.identityKey ?? null,
    });
    if (!r.success) for (const i of r.error.issues) ctx.addIssue(i);
  })
  .transform((v) => {
    if (v.identitySource === undefined && v.identityKey === undefined) return v;
    return {
      ...v,
      ...identitySchema.parse({
        identitySource: v.identitySource ?? "NONE",
        identityKey: v.identityKey ?? null,
      }),
    };
  });
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;
