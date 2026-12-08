# Pasopkan

Pasopkan is a platform for finding and booking events and experiences across Laos: festivals,
concerts, workshops and tours. Visitors pay with their bank app through PhaJay (BCEL One, LDB,
JDB Yes) and receive a QR e-ticket that staff scan at the door. Organizers submit events, which an
administrator reviews before they go live.

- Website: https://pasopkan.la
- API: https://api.pasopkan.la (health check: `/api/health`)

Business terms (Order, Payment, Refund, Organizer, …) are defined in [CONTEXT.md](CONTEXT.md).

## Projects

The repository holds two independent projects. Run npm commands inside the relevant folder.

| Folder | Stack | Hosting |
| --- | --- | --- |
| [backend](backend/README.md) | Express, TypeScript, Prisma, PostgreSQL, Supabase Auth and Storage | Railway (`api.pasopkan.la`) |
| [frontend](frontend/README.md) | React 19, Vite, Tailwind CSS v4, Supabase Auth client | Vercel (`pasopkan.la`) |

Main features:

- Sign-in with Google or a Lao phone number (OTP by SMS through Wenova).
- Checkout and refunds through PhaJay. Refunds always cover the whole payment.
- QR e-tickets, a staff scanner (`/staff-scanner`) and event-scoped staff access.
- Organizer event submission, and an admin dashboard at `/PskAdmin` for review, refunds and reports.
- Lao and English interface. The language is detected on first visit and remembered.

## Local setup

Use Node.js 24, npm and PostgreSQL. A database is required; there is no in-memory or mock fallback.

1. Run `npm ci` in both `backend` and `frontend`.
2. Copy each `.env.example` to `.env` and fill in your own values. Never commit `.env` files or
   secrets; production secrets live in the Railway and Vercel settings.
3. Configure Google OAuth (and the Phone provider, if needed) in the Supabase project that both
   projects use.
4. Follow [backend/DATABASE.md](backend/DATABASE.md) to provision a new, empty database.
5. In `backend`: `npm run db:generate`, then `npm run dev` (port 3000).
6. In `frontend`: `npm run dev`. Vite proxies `/api` to the backend on port 3000.

Use PhaJay sandbox (`PHAJAY_ENVIRONMENT=sandbox`) locally and on staging. Production runs in live
mode and moves real money, so never test checkout or refunds against production.

## Checks

| Project | Commands |
| --- | --- |
| backend | `npm run typecheck`, `npm run lint`, `npm test` (starts its own throwaway PostgreSQL), `npm run build` |
| frontend | `npm run build` (type-checks with tsc, then builds with Vite) |

GitHub Actions ([ci.yml](.github/workflows/ci.yml)) runs these on every push and pull request,
plus a dependency audit for both projects. The audit also runs weekly. Dependabot opens update
pull requests.

## Deploying

Both projects deploy automatically from `main`, so **merging to `main` is a production deploy**.
Railway runs `npm run db:migrate` before each backend deploy.

1. Branch from an up-to-date `main` and make the change. Add or update tests under
   `backend/tests/` for any backend behaviour change.
2. Push and open a pull request. Merge only when CI is green.
3. After merging, check that `/api/health` reports `"status":"ok"` and `"database":"connected"`,
   and that the homepage and an event page load without console errors.

Database changes go in a new folder under `backend/prisma/migrations/`. Never edit an existing
migration: production has already applied it.

The rules for risky areas (payments, refunds, rich text, migrations) are in [CLAUDE.md](CLAUDE.md).

## Documentation

- [Production deployment](docs/production-deployment.md): Vercel, Railway, DNS and Supabase settings.
- [Staging launch test](docs/staging-launch-test.md)
- [Authentication and access](docs/authentication-access.md),
  [access control and staff](docs/access-control.md),
  [identity linking](docs/auth-identity-linking.md)
- [Phone sign-in rollout](docs/phone-auth-rollout.md) and
  [Wenova SMS setup](backend/WENOVA_SMS_SETUP.md)
- [Organizer event submission flow](docs/organizer-event-submission-flow.md)
- [Storage rollout](docs/storage-rollout.md)
- [Implementation history](docs/prisma-implementation-status.md)
