# Pasopkan backend

Express + TypeScript API using Prisma and PostgreSQL, deployed to Railway as https://api.pasopkan.la. Supabase JWTs are verified against the project's public JWKS. No client-supplied identity is trusted without token verification.

## Setup

Run `npm ci`, copy .env.example to .env and configure DATABASE_URL and SUPABASE_URL. Follow [DATABASE.md](DATABASE.md) before applying migrations. Generate the client with `npm run db:generate`, then run `npm run dev`.

| Command               | Purpose                                                     |
| --------------------- | ----------------------------------------------------------- |
| npm run typecheck     | TypeScript checking                                         |
| npm run lint          | ESLint                                                      |
| npm test              | Temporary local PostgreSQL cluster and API/constraint tests |
| npm run test:sms-hook | Isolated Wenova hook tests (mocked gateway, no real SMS)    |
| npm run test:phajay   | Isolated PhaJay provider tests (mocked gateway)             |
| npm run build         | Generate Prisma client and bundle dist/server.js            |
| npm start             | Start production ESM build                                  |
| npm run db:generate   | Generate Prisma client, NOT a SQL migration                 |
| npm run db:validate   | Validate Prisma schema                                      |
| npm run db:migrate    | Deploy committed SQL migrations                             |
| npm run db:studio     | Open Prisma Studio                                          |

## Structure

- prisma/schema.prisma: relational models.
- prisma/migrations: versioned SQL, constraints, RLS and append-only audit trigger.
- src/lib/prisma.ts: adapter and shared client.
- src/services: business transactions and persistence.
- src/routes, controllers, validators, middlewares: API boundaries and authorization.
- tests: API tests with a local JWT issuer and an isolated database.

## Authorization and integrations

Business mutations require verified Supabase identity; checkout rejects anonymous sessions. Approved organizers can submit events; administrators publish them. Cancellation and refund approval are audited.

Google and Lao phone OTP login are supported through Supabase Auth. The browser calls the backend OTP endpoints, and Supabase sends the SMS through the backend's Send SMS Hook to Wenova.

Payments use PhaJay (`PHAJAY_ENVIRONMENT=sandbox` locally and on staging; production is live and moves real money). The payment webhook and the status poll both settle through `settlePaidPayment`, and a completed payment only ever moves to `refunded`. PhaJay refunds whole transactions only, so partial refunds are never created or approved. Payment status is authenticated and owner-scoped.

Media endpoints upload images to Supabase Storage and store references, not image data. Service-role credentials stay on the backend.

Event-scoped Staff assignments and gate authorization are documented in
[access-control.md](../docs/access-control.md).

Phone authentication setup and its live acceptance checklist are documented in
[phone-auth-rollout.md](../docs/phone-auth-rollout.md).

Wenova SMS delivery through the backend-only Supabase Send SMS Hook is documented in
[WENOVA_SMS_SETUP.md](WENOVA_SMS_SETUP.md).
