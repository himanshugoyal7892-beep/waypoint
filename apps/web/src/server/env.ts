import "server-only";
import { z } from "zod";

/**
 * Server environment, validated once on first use (not at import time, so `next build`
 * can run without a database). Never import this from client components: `server-only`
 * makes that a build error.
 */
const schema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    DATABASE_URL: z.string().url("DATABASE_URL must be a postgres connection URL."),
    DIRECT_URL: z.string().url().optional(),
    NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
    NEXT_PUBLIC_SDK_URL: z.string().url().default("http://localhost:3000/sdk/product-tour.js"),
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: z.string().optional(),
    CLERK_SECRET_KEY: z.string().optional(),
    RATE_LIMIT_DRIVER: z.enum(["memory", "upstash", "redis"]).default("memory"),
    /** Standard Redis (e.g. Medusa's), used when RATE_LIMIT_DRIVER=redis. */
    REDIS_URL: z.string().optional().or(z.literal("")),
    /**
     * Shared secret for the Medusa plugin's server-to-server calls (/api/integration/v1).
     * At least 32 characters. Leave empty to turn the integration API off.
     */
    WAYPOINT_INTEGRATION_SECRET: z.string().optional().or(z.literal("")),
    UPSTASH_REDIS_REST_URL: z.string().url().optional().or(z.literal("")),
    UPSTASH_REDIS_REST_TOKEN: z.string().optional(),
    /** Claude API key for the AI features. Without it the AI buttons explain how to turn them on. */
    ANTHROPIC_API_KEY: z.string().optional(),
    AI_MODEL: z.string().default("claude-sonnet-5-5"),
    /** Only for local end-to-end tests with a fake AI server. */
    AI_API_URL: z.string().url().default("https://api.anthropic.com/v1/messages"),
    BUILDER_PASS_TTL_MINUTES: z.coerce.number().int().min(5).max(120).default(120),
    /** Demo/staging escape hatch: allow the per-instance memory limiter in production. */
    ALLOW_MEMORY_RATE_LIMIT_IN_PRODUCTION: z.enum(["true", "false"]).default("false"),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === "production") {
      if (!env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || !env.CLERK_SECRET_KEY)
        ctx.addIssue({
          code: "custom",
          path: ["CLERK_SECRET_KEY"],
          message: "Clerk keys are required in production.",
        });
      if (
        env.RATE_LIMIT_DRIVER === "memory" &&
        env.ALLOW_MEMORY_RATE_LIMIT_IN_PRODUCTION !== "true"
      )
        ctx.addIssue({
          code: "custom",
          path: ["RATE_LIMIT_DRIVER"],
          message:
            "Use RATE_LIMIT_DRIVER=redis (or upstash) in production; the memory limiter is per-instance.",
        });
    }
    if (
      env.RATE_LIMIT_DRIVER === "upstash" &&
      (!env.UPSTASH_REDIS_REST_URL || !env.UPSTASH_REDIS_REST_TOKEN)
    )
      ctx.addIssue({
        code: "custom",
        path: ["UPSTASH_REDIS_REST_URL"],
        message: "Upstash URL and token are required.",
      });
    if (env.RATE_LIMIT_DRIVER === "redis" && !env.REDIS_URL)
      ctx.addIssue({ code: "custom", path: ["REDIS_URL"], message: "REDIS_URL is required." });
    if (env.WAYPOINT_INTEGRATION_SECRET && env.WAYPOINT_INTEGRATION_SECRET.length < 32)
      ctx.addIssue({
        code: "custom",
        path: ["WAYPOINT_INTEGRATION_SECRET"],
        message: "Use at least 32 characters (e.g. openssl rand -hex 32).",
      });
  });

export type ServerEnv = z.infer<typeof schema>;

let cached: ServerEnv | undefined;

export function env(): ServerEnv {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    // Names only. Never print values, which may be secrets.
    const problems = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid server environment: ${problems}`);
  }
  cached = parsed.data;
  return cached;
}
