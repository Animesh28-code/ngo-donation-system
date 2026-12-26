# KindLedger

[Explore the interactive recruiter demo](https://kindledger-animesh-demo.devotedweaver64.chatgpt.site)

A full-stack donation portal for studying reliable checkout, payment notifications and NGO operations. React and Express share one origin. MongoDB transactions keep donation records and audit entries consistent.

**Test environments only.** The local demo uses simulated outcomes. PayHere sandbox sends donors to hosted checkout. Neither mode handles live payments. Never enter real payment details or donor records.

## Try the portfolio demo

Open the link above to explore synthetic donations without credentials. Choose **Donate** on a campaign, start the simulation, select **Success** and download a sample PDF. Explore the 7, 30 and 90 day charts by cause. Use **Switch to donor** to submit a fictional NGO, then switch back to admin to review it and create a campaign. On mobile, open the navigation menu to change roles.

Each browser tab has its own in-memory data. Refreshing resets it. This static build has no shared database or payment submission. Use fictional information only. Build it separately with `npm run showcase` and serve `frontend/dist-showcase` over HTTPS or localhost.

## Full-stack workflows

- Donors submit an NGO name, registration ID and mission. An admin checks the registration manually and records a decision and note. No registry lookup is automated.
- Admins can create campaigns for verified organizations, edit goals and titles, pause and resume. Progress uses all successful gifts to the campaign across donors. Historical gifts keep the original campaign title.
- Analytics use successful orders grouped by UTC creation day, scoped to the signed-in donor or all donors for admins. The period and cause selectors filter the charts and summary cards. Campaign progress is lifetime.
- History supports status, reference, campaign, cause, UTC dates, amount range and review flag. The authenticated receipt endpoint checks access and current success before generating a demonstration PDF in the browser.
- MongoDB change streams send authenticated Server-Sent Events at `/api/updates`. The UI refreshes payment data after a change or reconnect. The static demo applies simulated changes locally. Use a replica set for the server, disable proxy buffering for SSE and account for one change stream per open client when sizing connections.

## Run a local demo

Install Node.js 24 and npm. Run these commands from the repository root.

```sh
npm ci
npm run demo
```

Open [the portal](http://127.0.0.1:5000) and [Swagger UI](http://127.0.0.1:5000/docs/). The first run downloads a MongoDB binary. The demo starts a disposable single-node replica set. The terminal prints a temporary admin password. Stopping the demo discards its data.

1. Register with fictional contact details and a password of at least 10 characters.
2. Choose a cause and an amount between LKR 30 and LKR 1,000,000. Simulate success, cancellation or failure. Leave another donation pending.
3. Sign out and sign in as admin@example.test with the generated password. Inspect the event timeline, export registrations and check the review queue. Pending records are flagged after 30 minutes.
4. To explore the API, log in with Swagger, paste the returned JWT into Authorize and use a unique Idempotency-Key of 12–100 characters for each new checkout. Repeat the same request with the same key to observe replay handling.

## Architecture

```mermaid
flowchart TD
  UI[React portal] --> API[Express API]
  API --> DB[(MongoDB replica set)]
  UI --> PH[PayHere sandbox checkout]
  PH --> N[Signed notification]
  N --> API
  W[Pending payment scanner] --> DB
```

- **Registration** is a single donor document independent of payment. Passwords are hashed with bcrypt. Sessions use one-hour JWTs. The API reloads roles from MongoDB. Public registration always creates a donor.
- **Checkout** stores integer minor units. A compound unique index on owner and request key prevents concurrent retries creating multiple donations. A changed payload under the same key returns HTTP 409. A unique order reference links payment events to the donor.
- **Confirmation** uses the [PayHere Checkout API](https://support.payhere.lk/api-&-mobile-sdk/checkout-api). The backend checks the merchant, notification signature, order, amount, currency and allowed status. Browser redirects cannot confirm a payment. Local simulations work only for the owning donor in demo mode.
- **Audit history** uses a unique order/state key for notifications. A transaction commits the state and audit record together. The application provides no event-edit endpoint. Only successes count toward confirmed funds. Chargebacks remove the order from this total.
- **Operations** include indexed order pagination, search, status filtering, CSV registration export with formula-prefix handling, administrator review notes and a background scan. Each minute the worker checks up to 100 stale orders. Database failures back off to a maximum of 15 minutes. A reviewed pending order can reappear after another 30 minutes. Review is manual and never substitutes for a signed payment confirmation.
- **API controls** include Helmet, JWT issuer and audience checks, per-IP limits, request size caps, restricted input fields and request IDs. These limits are process-local. No card numbers or CVVs are requested by the portal.

| Current state | Allowed new states |
| --- | --- |
| PENDING | SUCCESS, FAILED, CANCELLED |
| SUCCESS | CHARGEBACK |
| FAILED, CANCELLED, CHARGEBACK | Terminal |

Repeated confirmed events are acknowledged without another transition. Conflicting events return 409 and need operator investigation. The application does not automatically query a provider settlement API.

## Persistent local setup

Copy .env.example to .env and generate a unique JWT secret with the following command.

```sh
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Set JWT_SECRET, ADMIN_EMAIL and ADMIN_PASSWORD (12–72 bytes). Keep .env private. Admin credentials bootstrap a new account only. Changing the environment does not reset existing accounts. Use isolated databases and secrets for different environments.

**Docker Desktop** bundles a private MongoDB 7 single-node replica set and an application image. This local configuration binds the portal to 127.0.0.1 and keeps database files in a named volume.

```sh
docker compose up --build
```

**Existing MongoDB** requires a replica set or Atlas URI in MONGO_URI. Run the following after npm ci.

```sh
npm run build
node --env-file=.env backend/server.js
```

## Sandbox walkthrough

Use a PayHere sandbox merchant and an HTTPS origin under your control. Set PAYMENT_MODE to sandbox, configure PAYHERE_MERCHANT_ID and PAYHERE_MERCHANT_SECRET, and set PUBLIC_ORIGIN to the HTTPS origin without a trailing slash. Use a separate test database. The callback URL is PUBLIC_ORIGIN followed by /api/payhere/notify. PayHere needs to reach this address from the internet. Verify the sandbox account and domain settings before running the flow.

Submit a test checkout and inspect the matching ref in the dashboard. Refresh after the provider notification arrives. Compare the amount and status to the sandbox merchant record. Use the audit timeline to investigate delays. For deployment use the Dockerfile with a managed replica set, private secrets, HTTPS, validated proxy settings and monitoring. The single-node local Compose database has no authentication and must stay isolated. Only the isolated browser demo is published. Keep the full-stack test server private.

## Tests and engineering notes

```sh
npm test
npm run build
```

The integration suite runs against a disposable replica set. It covers parallel checkout, replay after chargeback, incorrect amount and currency, invalid signatures, transaction rollback, donor boundaries, rate limits and CSV escaping. The forced error during rollback testing is expected. GitHub Actions also builds the application image.

Read backend/payments.js for the state rules, backend/store.js for indexes and transactions, backend/app.js for HTTP authorization and frontend/src/main.jsx for the checkout flow. The OpenAPI schema is available at /openapi.json.

### Upgrade compatibility

This v2 branch replaces the old two-package layout, mock server, card forms and conflicting payment routes with one application. It uses new collections (ledgerusers, ledgerorders and ledgerevents) and API paths. Existing accounts and historical records are not migrated. Preserve the original branch and back up any existing database before evaluating migration. Treat the original project as historical reference. This release is a portfolio sandbox, with no production certification.
