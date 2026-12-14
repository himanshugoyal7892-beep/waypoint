# @redington/medusa-plugin-waypoint

Connects a **Medusa 2.4** backend to **Waypoint** (product tours, hosted at
`https://waypoint.redingtonpartner.com`).

What it adds to Medusa:

| Where                                      | What                                                                                                                                                                           |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Medusa Admin → sidebar → **Product tours** | 30-day visits, tours started/finished, completion rate, live tours; every tour with status, health score, steps and numbers. Buttons: **Open Waypoint**, **New tour with AI**. |
| Medusa Admin → a customer's page           | **Product tours** card: which tours this customer saw, finished or skipped, and when.                                                                                          |
| `GET /admin/waypoint/summary`              | Admin API behind the Product tours page (Medusa admin login required).                                                                                                         |
| `GET /admin/waypoint/customers/:id/tours`  | Admin API behind the customer card (Medusa admin login required).                                                                                                              |

The Medusa server talks to Waypoint's integration API with a shared secret. The secret never
reaches a browser. Waypoint stores only a salted hash of the customer id, never the id itself.

Tested on 14 Dec 2026 with `@medusajs/medusa` **2.4.0** (official 2.4.0 starter, Node 22,
PostgreSQL 16, Redis 7), in `medusa develop` and in a production `medusa build` + `medusa start`
behind HTTPS.

## Requirements

- Medusa **2.4.x**, Node **20+**
- A Waypoint server with `WAYPOINT_INTEGRATION_SECRET` set (see `docs/hosting-redington.md`)

## 1. Build and install the plugin

From this folder:

```bash
npm install
npm run build          # medusa plugin:build → .medusa/server
npm test               # 4 unit tests
```

Then install it in the Medusa app, either:

- **Private npm registry** (recommended): `npm publish --registry <your registry>`, then in the
  Medusa app `npm install @redington/medusa-plugin-waypoint`.
- **Tarball**: `npm pack` here, copy `redington-medusa-plugin-waypoint-1.0.0.tgz` to the Medusa
  app and `npm install ./redington-medusa-plugin-waypoint-1.0.0.tgz`.
- **Local development**: `npx medusa plugin:publish` here, then `npx medusa plugin:add
@redington/medusa-plugin-waypoint` in the Medusa app.

## 2. Register it in `medusa-config.ts`

```ts
module.exports = defineConfig({
  projectConfig: {
    /* … */
  },
  plugins: [
    {
      resolve: "@redington/medusa-plugin-waypoint",
      options: {
        waypointUrl: process.env.WAYPOINT_URL,
        projectKey: process.env.WAYPOINT_PROJECT_KEY,
        integrationSecret: process.env.WAYPOINT_INTEGRATION_SECRET,
        customerIdField: process.env.WAYPOINT_CUSTOMER_ID_FIELD || "id",
      },
    },
  ],
});
```

Medusa server environment:

```bash
WAYPOINT_URL=https://waypoint.redingtonpartner.com
WAYPOINT_PROJECT_KEY=pk_...            # Waypoint → project → Install
WAYPOINT_INTEGRATION_SECRET=...        # exactly the same value as on the Waypoint server
WAYPOINT_CUSTOMER_ID_FIELD=id          # or metadata.customer_code (see below)
```

The plugin has no database tables, so there is nothing to migrate.

## 3. Add the two admin screens (required on Medusa 2.4)

Medusa 2.4's production build (`medusa build`) only bundles admin screens from the app's own
`src/admin` folder, not from plugins. So the screens ship as files to copy:

```bash
# in the Medusa app
cp -r node_modules/@redington/medusa-plugin-waypoint/admin-extensions/routes  src/admin/
cp -r node_modules/@redington/medusa-plugin-waypoint/admin-extensions/widgets src/admin/
cp -r node_modules/@redington/medusa-plugin-waypoint/admin-extensions/lib     src/admin/
```

Result:

```
src/admin/routes/product-tours/page.tsx     → sidebar "Product tours"
src/admin/widgets/customer-tours.tsx        → card on customer pages
src/admin/lib/{sdk.ts,format.ts,not-configured.tsx}
```

They use only `@medusajs/ui`, `@medusajs/icons` and `@medusajs/admin-sdk`, which every Medusa 2.4
app already has. Then `npx medusa build` (or `medusa develop`) as usual.

## 4. Which customer id the storefront sends

The customer card matches a Medusa customer to Waypoint's visitor history by the id the
storefront gives Waypoint:

- **`id`** (default): the storefront calls `ProductTour.identify(customer.id)` when a customer is
  logged in, or exposes it as a page variable / Google Tag Manager field that Waypoint reads
  (Waypoint → project → Settings → Recognise logged-in users).
- **`metadata.<key>`**: if the storefront sends another value (Redington's GTM sends
  `customer_code`), store it on the Medusa customer as `metadata.customer_code` and set
  `WAYPOINT_CUSTOMER_ID_FIELD=metadata.customer_code`.

Next.js storefront example (server layout; Medusa's starter has `retrieveCustomer()`). Set
Waypoint → project → Settings → Recognise logged-in users → **Page variable** `waypointUserId`:

```tsx
// app/[countryCode]/(main)/layout.tsx (server component)
const customer = await retrieveCustomer().catch(() => null)
const waypoint = JSON.stringify({
  projectId: process.env.NEXT_PUBLIC_WAYPOINT_PROJECT_KEY,
  userId: customer?.id ?? null,
}).replace(/</g, "\\u003c")

// inside the returned JSX, before {children}:
<script
  dangerouslySetInnerHTML={{
    __html: `var w=${waypoint};window.ProductTourConfig={projectId:w.projectId};window.waypointUserId=w.userId;`,
  }}
/>
<script src="https://waypoint.redingtonpartner.com/sdk/product-tour.js" async />
```

The inline script runs first, so the config and the logged-in id are ready when the visitor
script loads. Logged-out visitors get `null` and are treated as anonymous.

If the storefront already loads Waypoint through Google Tag Manager, keep that and only make sure
the logged-in id is available (page variable, data layer field or cookie).

## Troubleshooting

| Message on the Product tours page                        | Fix                                                                           |
| -------------------------------------------------------- | ----------------------------------------------------------------------------- |
| "Waypoint isn't connected yet. … Missing: X"             | Set X on the Medusa server and restart.                                       |
| "Waypoint rejected the integration secret"               | The two `WAYPOINT_INTEGRATION_SECRET` values differ.                          |
| "Waypoint has no project with this WAYPOINT_PROJECT_KEY" | Copy the key from Waypoint → project → Install.                               |
| "Couldn't reach Waypoint at …"                           | Check `WAYPOINT_URL`, DNS and firewall from the Medusa server.                |
| Customer card: "has no 'metadata.x' value"               | That customer has no such metadata; the storefront can't have sent it either. |
