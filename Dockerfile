# Waypoint web app (dashboard, APIs, visitor script) for self-hosting,
# e.g. https://waypoint.redingtonpartner.com. Build from the repository root:
#
#   docker build -t waypoint:1.0.0 \
#     --build-arg NEXT_PUBLIC_APP_URL=https://waypoint.redingtonpartner.com \
#     --build-arg NEXT_PUBLIC_SDK_URL=https://waypoint.redingtonpartner.com/sdk/product-tour.js \
#     --build-arg NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_live_... .
#
# NEXT_PUBLIC_* values are public and baked into the browser code at build time.
# Secrets (database, Clerk secret key, integration secret) are runtime environment only.

FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/* && corepack enable
WORKDIR /app

# ---- build ----
FROM base AS build
ENV NEXT_TELEMETRY_DISABLED=1
COPY . .
RUN pnpm install --frozen-lockfile
ARG NEXT_PUBLIC_APP_URL
ARG NEXT_PUBLIC_SDK_URL
ARG NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL \
    NEXT_PUBLIC_SDK_URL=$NEXT_PUBLIC_SDK_URL \
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=$NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY \
    NEXT_OUTPUT=standalone
RUN pnpm --filter @waypoint/sdk build \
  && pnpm --filter @waypoint/web exec prisma generate \
  && pnpm --filter @waypoint/web exec next build

# ---- run ----
FROM base AS run
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
# Prisma CLI (same version as the app) to apply database migrations on start.
RUN npm install -g prisma@6.16.2 && npm cache clean --force
COPY --from=build --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /app/apps/web/public ./apps/web/public
COPY --from=build --chown=node:node /app/apps/web/prisma ./apps/web/prisma
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/sdk/product-tour.js').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Apply pending migrations, then start. Set RUN_MIGRATIONS=false to run them separately.
CMD ["sh", "-c", "if [ \"${RUN_MIGRATIONS:-true}\" = \"true\" ]; then prisma migrate deploy --schema apps/web/prisma/schema.prisma; fi && exec node apps/web/server.js"]
