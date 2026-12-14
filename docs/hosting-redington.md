# Hosting Waypoint on waypoint.redingtonpartner.com (with Medusa 2.4)

For the Redington dev team. Goal: run Waypoint on our own infrastructure next to the Medusa 2.4
backend, at `https://waypoint.redingtonpartner.com`, and show tours data inside Medusa Admin.

## How the pieces fit

```
 Browser on redingtonpartner.com ──(visitor script, events)──►  waypoint.redingtonpartner.com
                                                                   │  Next.js app (Docker)
 Waypoint dashboard users ───────(Clerk sign-in)───────────────►   │  dashboard + APIs + /sdk
                                                                   │
 Medusa 2.4 server ──(server-to-server, shared secret)──────────►  /api/integration/v1/*
   └ plugin @redington/medusa-plugin-waypoint                      │
   └ Medusa Admin: "Product tours" page + customer card            │
                                                                   ▼
                          PostgreSQL server (Medusa's) ── database "waypoint" (separate)
                          Redis (Medusa's) ── keys "waypoint:rl:*" (rate limiting)
```

- Waypoint is a separate app. It does **not** run inside Medusa and does not touch Medusa's
  database or tables.
- It can share Medusa's PostgreSQL **server** (own database `waypoint`, own user) and Medusa's
  **Redis** (own key prefix).
- Stack: TypeScript, Next.js 15 / React 19, Prisma 6, PostgreSQL 14+, Node 22 (Docker image).

## What changed for Medusa 2.4 (in this release)

| Change                                                                                                       | Why                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `integrations/medusa-plugin-waypoint`: a Medusa 2.4 plugin (module + admin API routes) and two admin screens | Tours data in Medusa Admin; customer tour history on customer pages                                                            |
| `GET /api/integration/v1/projects/{key}/summary` and `…/customers/{id}/tours` in Waypoint                    | Read-only, server-to-server, `Authorization: Bearer <WAYPOINT_INTEGRATION_SECRET>`, constant-time check, rate-limited, no CORS |
| `RATE_LIMIT_DRIVER=redis` + `REDIS_URL`                                                                      | Use Medusa's standard Redis instead of a hosted Upstash                                                                        |
| `Dockerfile`, `deploy/` (compose, nginx, env template)                                                       | Self-hosting instead of Vercel                                                                                                 |
| `NEXT_OUTPUT=standalone` build option                                                                        | Small production server bundle for the image                                                                                   |
| CSP allows the Clerk production domain from the publishable key                                              | Clerk serves sign-in from `clerk.waypoint.redingtonpartner.com` on our domain                                                  |

## Step by step

### 1. DNS and certificate

- `waypoint.redingtonpartner.com` → the host or load balancer that runs the container.
- TLS certificate for that name.
- Clerk production also needs the DNS records Clerk shows in step 3 (`clerk.`, `accounts.` and email
  records under `waypoint.redingtonpartner.com`).

### 2. Database and Redis

On Medusa's PostgreSQL server:

```sql
CREATE USER waypoint WITH PASSWORD '<strong password>';
CREATE DATABASE waypoint OWNER waypoint;
```

Migrations run automatically when the container starts (`prisma migrate deploy`). To run them as a
separate release step instead, set `RUN_MIGRATIONS=false` and run
`prisma migrate deploy --schema apps/web/prisma/schema.prisma` with the same `DATABASE_URL`/`DIRECT_URL`.

Redis: reuse Medusa's (`REDIS_URL`). If Redis is down, Waypoint lets traffic through rather
than taking tours offline.

### 3. Clerk (dashboard sign-in)

1. In Clerk, create a **production** instance with domain `waypoint.redingtonpartner.com`.
2. Add the DNS records it lists and wait until Clerk shows them as verified.
3. Copy `pk_live_…` and `sk_live_…`.
4. Optional: restrict sign-up to `@redington…` email domains (Clerk → Restrictions).

### 4. Configure and build Waypoint

```bash
cp deploy/waypoint.env.example deploy/waypoint.env    # fill in; never commit it
openssl rand -hex 32                                  # → WAYPOINT_INTEGRATION_SECRET
cd deploy
docker compose --env-file waypoint.env up -d --build
```

`NEXT_PUBLIC_*` values are compiled into the browser code, so **rebuild the image** when they change.
The secrets are read at runtime only.

### 5. nginx

Use `deploy/nginx/waypoint.redingtonpartner.com.conf`:

- HTTPS
- `X-Forwarded-Proto`
- `X-Forwarded-For` set to the real client IP (Waypoint rate-limits by it)
- 75 s read timeout for AI drafts

Optionally allow `/api/integration/` only from the Medusa servers.

Check it:

```bash
curl -I https://waypoint.redingtonpartner.com/sdk/product-tour.js       # 200
curl -s -o /dev/null -w "%{http_code}\n" \
  https://waypoint.redingtonpartner.com/api/integration/v1/projects/pk_x/summary   # 401 without secret
```

### 6. First sign-in and project

1. Sign in at `https://waypoint.redingtonpartner.com`.
2. Create the project (or re-create "Interstellar").
3. Under **Allowed websites**, add the UAT and production storefront addresses.
4. Copy the project key (`pk_…`) from **Install**.
5. Recreate or import the demo tours (see "Moving the demo data" below).

### 7. Medusa plugin

Follow `integrations/medusa-plugin-waypoint/README.md`:

1. Build and install the plugin.
2. Register it in `medusa-config.ts`.
3. Set `WAYPOINT_URL`, `WAYPOINT_PROJECT_KEY` and `WAYPOINT_INTEGRATION_SECRET` (the same value as in
   Waypoint) on the Medusa server.
4. Copy the two admin screens into `src/admin`.
5. Run `medusa build`, then deploy Medusa.

### 8. Storefront (Google Tag Manager)

- Update the Waypoint tag in UAT container `GTM-WH3GBP3N` (then production) so the script loads from
  `https://waypoint.redingtonpartner.com/sdk/product-tour.js` with the new project key.
- Test in GTM Preview, then publish.
- If redingtonpartner.com sends a Content-Security-Policy, add `https://waypoint.redingtonpartner.com`
  to `script-src` and `connect-src`.
- Logged-in customers: keep `customer_code` from the data layer (Waypoint Settings). Then set
  `WAYPOINT_CUSTOMER_ID_FIELD=metadata.customer_code` in Medusa, if Medusa customers carry it in
  metadata. Otherwise expose the Medusa customer id (see the plugin README).

### 9. Retire the demo

After a week on the new domain, delete the Vercel projects (`waypoint-vfka` and the failing
`waypoint`), the Neon database and the Clerk development instance.

## Moving the demo data

The demo database on Neon holds 4 tours in project "Interstellar". Options:

- **Recreate** in the new dashboard. "Draft with AI" makes this quick, and the tour IDs change, so
  demo links with `?tour_start=` change too.
- **Copy** with `pg_dump --data-only -t '"Project"' -t '"Tour"' -t '"TourStep"'` from Neon and
  restore into the new database, after creating your user by signing in once. Then set
  `"Project"."createdById"` to your new user id. The tour IDs and links stay the same.

## Environment variables (Waypoint)

| Name                                | Secret  | Notes                                                |
| ----------------------------------- | ------- | ---------------------------------------------------- |
| `NEXT_PUBLIC_APP_URL`               | no      | `https://waypoint.redingtonpartner.com` (build time) |
| `NEXT_PUBLIC_SDK_URL`               | no      | `…/sdk/product-tour.js` (build time)                 |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | no      | `pk_live_…` (build time)                             |
| `CLERK_SECRET_KEY`                  | **yes** | `sk_live_…`                                          |
| `DATABASE_URL`, `DIRECT_URL`        | **yes** | Postgres `waypoint` database                         |
| `RATE_LIMIT_DRIVER`                 | no      | `redis`                                              |
| `REDIS_URL`                         | **yes** | Medusa's Redis                                       |
| `WAYPOINT_INTEGRATION_SECRET`       | **yes** | ≥ 32 chars; same value in Medusa                     |
| `ANTHROPIC_API_KEY`                 | **yes** | Optional; empty = AI demo mode                       |
| `AI_MODEL`                          | no      | Default `claude-sonnet-5-5`                          |
| `RUN_MIGRATIONS`                    | no      | `true` (default) / `false`                           |

## What was tested (14 Dec 2026)

- Waypoint `scripts/verify.sh`: all steps pass (lint, type-check, unit tests, SDK size, production build).
- Standalone production build run with plain Node:
  - visitor script, public tours API and integration API answer
  - rate limiting runs on Redis
  - the CSP includes `clerk.waypoint.redingtonpartner.com`
- Real Medusa **2.4.0** app (official starter at 2.4.0) with the plugin installed, in dev mode and
  in production (`medusa build` + `medusa start` behind HTTPS):
  - the "Product tours" page and the customer card both render
  - a storefront visit by a logged-in customer appears on that customer's card
  - Waypoint's database never contains the raw customer id
- Plugin unit tests: 4/4.
- **Not tested here:** building the Docker image (no Docker engine in the test environment),
  Clerk production sign-in, and Redington's real network, GTM and CSP.
