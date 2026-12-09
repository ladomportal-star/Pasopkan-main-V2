# Pasopkan

Pasopkan ([pasopkan.la](https://pasopkan.la)) is a website for finding and booking events in Laos,
such as festivals, concerts, workshops and tours.

- **Visitors** pay with their bank app through **PhaJay** (BCEL One, LDB, JDB Yes and others).
  They get a QR e-ticket, which staff scan at the door.
- **Organizers** submit events. An **admin** reviews each event before it goes live.
- The site works in **Lao and English**, and can be installed on a phone as an app (PWA).

This README is a handover guide. Read it top to bottom once, and you should be able to run the
project, change it and release it safely.

> [!WARNING]
> **Merging into `main` releases to production straight away**, for both the website and the API.
> Payments are in **live mode**: checkout and refunds move real money. Never test them on the live
> site.

---

## Contents

1. [How the system fits together](#1-how-the-system-fits-together)
2. [Accounts and services you need access to](#2-accounts-and-services-you-need-access-to)
3. [Folder map](#3-folder-map)
4. [Run it on your computer](#4-run-it-on-your-computer)
5. [Environment variables](#5-environment-variables)
6. [Making a change and releasing it](#6-making-a-change-and-releasing-it)
7. [Where to find things in the code](#7-where-to-find-things-in-the-code)
8. [Rules for risky areas](#8-rules-for-risky-areas)
9. [Common tasks](#9-common-tasks)
10. [Troubleshooting](#10-troubleshooting)
11. [More documentation](#11-more-documentation)
12. [Open ideas and unfinished work](#12-open-ideas-and-unfinished-work)

---

## 1. How the system fits together

```
 Browser / phone app
        │
        ▼
 Frontend  (React + Vite)              → hosted on Vercel  → https://pasopkan.la
        │  calls /api/...
        ▼
 Backend API (Express + TypeScript)    → hosted on Railway → https://api.pasopkan.la
        │
        ├── PostgreSQL database (Supabase), read and written through Prisma
        ├── Supabase Auth (Google sign-in, phone sign-in) and Supabase Storage (images)
        ├── PhaJay: payments, refunds and payouts to organizers
        └── Wenova: sends the SMS codes for phone sign-in
```

- The **frontend** never talks to the database directly. It calls the **backend API**.
- The **backend** decides who is allowed to do what, and is the only part that touches the database
  and PhaJay.
- Both deploy **automatically** whenever `main` changes on GitHub.

Business words like Order, Payment, Refund, Organizer and Check-in are defined in
[CONTEXT.md](CONTEXT.md). Use the same words in code and conversations.

## 2. Accounts and services you need access to

Ask the project owner to invite you to each of these. **Secrets (passwords, API keys) are only ever
stored in these dashboards, never in the code or in chat.**

| Service | What it is used for | What you need |
| --- | --- | --- |
| **GitHub** (`ladomportal-star/Pasopkan-main-V2`) | Code, pull requests, automatic checks (CI) | Write access |
| **Vercel** | Hosts the frontend; frontend settings and secrets | Team member |
| **Railway** | Hosts the backend; backend settings, secrets and logs | Project member |
| **Supabase** (project `Pasopkan_db`) | Database, sign-in, image storage | Project member |
| **PhaJay** | Payment provider (live account and sandbox account) | Merchant dashboard login |
| **Wenova** | SMS sending for phone sign-in | Dashboard login |
| **Google Cloud** | Google sign-in (OAuth) and maps | Project access |
| **Domain/DNS** for `pasopkan.la` | Points the domain to Vercel and Railway | Only if DNS must change |

## 3. Folder map

```
.
├── README.md            ← you are here
├── CONTEXT.md           ← glossary of business terms
├── CLAUDE.md            ← working rules (also read by the Claude Code AI assistant)
├── docs/                ← deeper guides (deployment, sign-in, access control, …)
├── .github/workflows/   ← automatic checks run on every push (ci.yml)
│
├── backend/             ← the API (Express + Prisma), deployed to Railway
│   ├── src/
│   │   ├── server.ts, app.ts   start-up and middleware wiring
│   │   ├── routes/             URL → handler (one file per area: payment, event, ticket, …)
│   │   ├── controllers/        reads the request, calls a service, sends the response
│   │   ├── services/           the business logic (payments, orders, check-in, payouts, …)
│   │   ├── validators/         input rules for each request (Zod)
│   │   ├── middlewares/        sign-in check, input validation, error handling
│   │   └── config/env.ts       every environment variable the backend reads
│   ├── prisma/
│   │   ├── schema.prisma       the database tables (21 models)
│   │   └── migrations/         one folder per database change, applied in order
│   ├── tests/                  automatic tests (Vitest), one file per area
│   └── railway.json            Railway build and start settings
│
└── frontend/            ← the website (React 19 + Vite + Tailwind CSS v4), deployed to Vercel
    ├── src/
    │   ├── App.tsx             all page routes (URLs)
    │   ├── pages/              one file per page (Home, EventDetails, Checkout, Account, …)
    │   ├── components/         reusable pieces (Navbar, EventCard, admin tabs, …)
    │   ├── context/            app-wide state: sign-in, language, notifications, theme
    │   └── lib/                helpers: api.ts (calls the backend), sanitizeHtml.ts, …
    ├── public/                 static files: icons, bank logos, sw.js (offline/PWA worker)
    └── vercel.json             Vercel settings, security headers and CSP
```

## 4. Run it on your computer

You need **Node.js 24**, **npm** and a **PostgreSQL** database (a local one, or a separate Supabase
project). There is no fake or in-memory database. **Never point your computer at the production
database.**

```bash
git clone https://github.com/ladomportal-star/Pasopkan-main-V2.git
```

```bash
cd Pasopkan-main-V2/backend && npm ci && cp .env.example .env
```

```bash
cd ../frontend && npm ci && cp .env.example .env
```

Then:

1. Fill in both `.env` files (see [section 5](#5-environment-variables)). Use a **test** Supabase
   project and the **PhaJay sandbox** (`PHAJAY_ENVIRONMENT=sandbox`).
2. Prepare an empty database by following [backend/DATABASE.md](backend/DATABASE.md).
3. Start the backend (http://localhost:3000):

   ```bash
   cd backend && npm run db:generate && npm run dev
   ```

4. In a second terminal, start the frontend. Open the address it prints; Vite forwards `/api` to the
   backend.

   ```bash
   cd frontend && npm run dev
   ```

5. Sign in with Google. To give yourself admin rights locally, see
   [Make someone an admin](#make-someone-an-admin).

## 5. Environment variables

Each project reads its settings from `.env` locally, and from the **Railway** (backend) or
**Vercel** (frontend) dashboard in production. The full list with comments is in each
`.env.example`. The backend checks them at start-up in `backend/src/config/env.ts`.

**Backend** (`backend/.env`):

| Variables | Purpose |
| --- | --- |
| `DATABASE_URL`, `DIRECT_DATABASE_URL` (or the `SQL_*` set), `DATABASE_SSL`, `DATABASE_POOL_MAX` | Database connection |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Sign-in checks and image storage |
| `SUPABASE_SEND_SMS_HOOK_SECRET`, `WENOVA_SMS_*` | Sending SMS codes for phone sign-in |
| `PAYMENT_PROVIDER`, `PAYMENT_API_BASE_URL`, `PAYMENT_API_KEY`, `PAYMENT_MERCHANT_ID`, `PAYMENT_WEBHOOK_SECRET` | PhaJay connection |
| `PHAJAY_ENVIRONMENT` (`sandbox` or `live`), `PHAJAY_PAYOUT_MODE` | Test or real money; how organizer payouts are made |
| `CORS_ORIGIN`, `PORT`, `NODE_ENV`, `LOG_LEVEL`, `RATE_LIMIT_*`, `FRONTEND_DIST` | General server settings |

**Frontend** (`frontend/.env`):

| Variable | Purpose |
| --- | --- |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Sign-in from the browser (public values) |
| `VITE_API_URL` | Backend address. Leave empty locally so `/api` goes through Vite. |

## 6. Making a change and releasing it

1. **Branch.** Start from an up-to-date `main` and create a branch named `fix/<topic>` or
   `feat/<topic>`. Never commit directly to `main`.
2. **Change and test.** For any backend behaviour change, add or update a test in `backend/tests/`,
   especially for payments, orders, refunds, check-in and permissions.
3. **Run the checks yourself** (optional, CI runs them anyway):

   | Folder | Commands |
   | --- | --- |
   | `backend` | `npm run typecheck`, `npm run lint`, `npm test` (starts its own temporary PostgreSQL; it never touches a real database) |
   | `frontend` | `npm run build` (type-checks, then builds) |

4. **Open a pull request** into `main`. GitHub Actions ([ci.yml](.github/workflows/ci.yml)) runs the
   checks above, plus a security audit of dependencies. **Merge only when every check is green.**
5. **Merging releases it.** Vercel rebuilds the website. Railway runs the database migrations
   (`npm run db:migrate`) and then restarts the API. This usually takes a few minutes.
6. **Check production after every merge:**
   - https://api.pasopkan.la/api/health shows `"status":"ok"` and `"database":"connected"`.
   - The homepage and an event page open with no errors in the browser console.
   - For admin changes, look at the admin dashboard at `/PskAdmin` without changing anything.

**If a release breaks something:** in Vercel, choose the previous deployment and **Instant
Rollback**. In Railway, **redeploy** the previous deployment. Then fix the problem on a branch.
Rolling back the code does **not** undo a database migration.

## 7. Where to find things in the code

| Feature | Backend | Frontend |
| --- | --- | --- |
| Sign-in (Google, phone OTP) | `middlewares/auth.middleware.ts`, `services/otp.service.ts`, `services/sms-hook.service.ts` | `context/AuthContext.tsx`, `pages/Login.tsx`, `pages/Register.tsx` |
| User profile | `routes/account.routes.ts`, `controllers/account.controller.ts` | `pages/EditProfile.tsx`, `pages/Account.tsx` |
| Events (create, edit, list) | `services/event.service.ts`, `validators/event.validator.ts` | `pages/CreateEvent.tsx`, `pages/EventDetails.tsx`, `pages/Home.tsx` |
| Checkout and payments | `services/payment.service.ts`, `services/phajay-provider.ts`, `routes/payment-webhook.routes.ts`, `services/order-reservation.ts` | `pages/Checkout.tsx` |
| Tickets and QR | `services/ticket.service.ts` | `components/ETicketModal.tsx`, `pages/Dashboard.tsx` |
| Check-in at the door | `services/checkin.service.ts`, `services/staff.service.ts` | `pages/StaffScanner.tsx`, `components/EventStaffManager.tsx` |
| Refunds | `services/payment.service.ts`, `routes/moderation.routes.ts` | `components/AdminRefunds.tsx`, `components/RefundsManagementTab.tsx` |
| Organizer payouts | `services/payout.service.ts` | `components/AdminPayouts.tsx` |
| Organizer area | `services/organizer.service.ts`, `routes/organizer.routes.ts` | `pages/Account.tsx` (Manage Event tab), `pages/ApprovalCenter.tsx` |
| Admin dashboard (`/PskAdmin`) | `routes/moderation.routes.ts`, `services/moderation.service.ts` | `pages/ApprovalCenter.tsx`, `components/admin/`, `components/Admin*.tsx` |
| Notifications | `services/notification.service.ts` | `context/NotificationsContext.tsx`, `pages/Notifications.tsx` |
| Images | `services/media.service.ts`, `services/inline-media.service.ts` | `lib/media.ts`, `lib/imageCompression.ts` |
| Lao/English text | — | `context/LanguageContext.tsx`; admin text in `lib/adminI18n/`; most pages choose the language inline |
| SEO (sitemap, share previews) | `routes/seo.routes.ts` | `components/SEO.tsx`, `frontend/middleware.ts` |
| Offline / installable app | — | `public/sw.js`, `public/manifest.json` |

Backend paths are under `backend/src/`, frontend paths under `frontend/src/`, except where shown.

## 8. Rules for risky areas

These rules protect real money and real users. The full list is in [CLAUDE.md](CLAUDE.md).

- **Payments:** the PhaJay webhook and the status check must both confirm payments through
  `settlePaidPayment` in `payment.service.ts`. A completed payment can only change to `refunded`.
- **Refunds:** PhaJay refunds whole transactions only. Never create or approve a partial refund.
- **Testing payments:** only with the PhaJay **sandbox** on a local or staging backend, never on
  production.
- **Organizer-written HTML** (event descriptions) must pass through
  `frontend/src/lib/sanitizeHtml.ts` before it is shown, to block malicious code.
- **Database changes:** add a **new** folder under `backend/prisma/migrations/`. Never edit an
  existing migration; production has already applied it.
- **Secrets:** never commit `.env` files, keys or passwords.

## 9. Common tasks

### Change the database

1. Edit `backend/prisma/schema.prisma`.
2. Create a new migration folder in `backend/prisma/migrations/`, named with a date and a short name
   (for example `20261209000000_add_event_tags`), containing a `migration.sql` with the SQL change.
3. Run `npm run db:generate`, update the code and tests, then open a pull request. Railway applies
   the migration automatically on release.

### Add a new API endpoint

1. Add the input rules in `validators/`.
2. Put the logic in `services/`.
3. Add a small handler and route in `controllers/` and `routes/`, then register the route in
   `routes/index.ts` if it is a new file.
4. Add a test in `backend/tests/`.

### Add a new page

1. Create it in `frontend/src/pages/`.
2. Add its URL in `frontend/src/App.tsx`.
3. Write the text in both Lao and English.

### Make someone an admin

- **If an admin already exists:** use the user management in the admin dashboard at `/PskAdmin`.
  The system refuses to remove or demote the last active admin.
- **For the very first admin:** the person signs in once. Then, in the Supabase SQL editor, set
  `role` to `admin` on their row in the `"User"` table. Do this carefully, on one row only.

### Watch what is happening in production

- **Server logs and errors:** Railway → backend service → Logs.
- **Website build status:** Vercel → Deployments.
- **Data (read-only checks):** Supabase → SQL editor or Table editor.

## 10. Troubleshooting

| Problem | What to check |
| --- | --- |
| A fix is live but a phone still shows the old site | The offline worker (`public/sw.js`) caches files. Close and reopen the app, or reload the page twice. When you change `sw.js`, raise its `CACHE_VERSION`. |
| `/api/health` says the database is not connected | Railway variables `DATABASE_URL` / `DIRECT_DATABASE_URL`, and the Supabase project status. |
| CI fails on `npm test` | Read the failing test name in the GitHub Actions log. The tests use their own temporary database, so the cause is in the code, not in production data. |
| Phone sign-in SMS does not arrive | The `WENOVA_SMS_*` variables and the Supabase SMS hook. See [backend/WENOVA_SMS_SETUP.md](backend/WENOVA_SMS_SETUP.md). |
| A payment shows as paid at PhaJay but pending on Pasopkan | Railway logs for the webhook (`payment-webhook.routes.ts`). The status poll also settles payments. |
| Images do not appear | Supabase Storage buckets and policies, and the `img-src` rule in `frontend/vercel.json`. |
| A page shows a 400 error after saving a form | The backend validator in `backend/src/validators/` rejected the data; the response says which field. |

## 11. More documentation

- [CONTEXT.md](CONTEXT.md): glossary of business terms
- [CLAUDE.md](CLAUDE.md): working rules and risky areas
- [backend/README.md](backend/README.md) and [frontend/README.md](frontend/README.md)
- [backend/DATABASE.md](backend/DATABASE.md): setting up a database
- [Production deployment](docs/production-deployment.md): Vercel, Railway, DNS and Supabase
  settings
- [Staging launch test](docs/staging-launch-test.md): a checklist for testing a release safely
- [Authentication and access](docs/authentication-access.md),
  [access control and staff](docs/access-control.md),
  [identity linking](docs/auth-identity-linking.md)
- [Phone sign-in rollout](docs/phone-auth-rollout.md) and
  [Wenova SMS setup](backend/WENOVA_SMS_SETUP.md)
- [Organizer event submission flow](docs/organizer-event-submission-flow.md)
- [Storage rollout](docs/storage-rollout.md)
- [Implementation history](docs/prisma-implementation-status.md)

## 12. Open ideas and unfinished work

These have been discussed but not built yet:

- Stop admins from suspending or deleting an organizer who still has upcoming events with sold
  tickets.
- The site promises organizer payouts within "3-5 business days", but nothing in the system enforces
  or tracks that deadline.
- Decide whether social media links should also be removed from the public event page and the
  Create Event form. They were already removed from the organizer's profile card.
- Version history for the Terms and Privacy pages.
- Separate permission levels for different admins.
- Two-step sign-in (2FA) for admin accounts.
