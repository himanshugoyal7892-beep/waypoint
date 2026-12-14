import path from "node:path";
import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

/**
 * A Clerk production instance serves sign-in from its own subdomain of the app domain
 * (e.g. clerk.waypoint.redingtonpartner.com). That host is encoded in the publishable key, so
 * read it from there and allow it in the CSP next to Clerk's shared hosts.
 */
function clerkFrontendHost(): string {
  const key = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "";
  const m = /^pk_(?:live|test)_(.+)$/.exec(key);
  if (!m) return "";
  try {
    const host = Buffer.from(m[1]!, "base64").toString("utf8").replace(/\$$/, "");
    return /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host) ? `https://${host}` : "";
  } catch {
    return "";
  }
}
const clerkHost = clerkFrontendHost();

// Clerk needs its Frontend API + image hosts. 'unsafe-eval' only in dev (React Refresh).
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${isDev ? "'unsafe-eval'" : ""} https://*.clerk.accounts.dev https://*.clerk.com ${clerkHost} https://challenges.cloudflare.com`,
  `connect-src 'self' https://*.clerk.accounts.dev https://*.clerk.com ${clerkHost}`,
  `img-src 'self' data: https://img.clerk.com ${clerkHost}`,
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "frame-src https://challenges.cloudflare.com",
  "worker-src 'self' blob:",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const standalone = process.env.NEXT_OUTPUT === "standalone";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Self-hosting (Docker): a small server bundle with only the files it needs.
  ...(standalone
    ? { output: "standalone" as const, outputFileTracingRoot: path.join(__dirname, "../../") }
    : {}),
  poweredByHeader: false,
  transpilePackages: ["@waypoint/shared"],
  // ESLint runs as its own step (pnpm lint) with the shared flat config.
  eslint: { ignoreDuringBuilds: true },
  async headers() {
    return [
      // Dashboard + admin API: strict headers. Public/builder APIs set their own CORS headers.
      { source: "/((?!api/public|api/builder|sdk).*)", headers: securityHeaders },
      {
        source: "/sdk/:file*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=300, stale-while-revalidate=86400" },
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
    ];
  },
};

export default nextConfig;
