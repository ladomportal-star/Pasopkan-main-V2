# Pasopkan frontend

React 19 + Vite + Tailwind CSS v4, deployed to Vercel as https://www.pasopkan.la (https://pasopkan.la forwards there). Business data uses the backend /api endpoints. Supabase Auth handles Google and phone (OTP) sign-in.

## Setup

Run npm ci, copy .env.example to .env, and configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY for the same project as the backend. Only public credentials belong in frontend configuration.

Run npm run dev. Vite proxies /api to localhost:3000; VITE_API_PROXY_TARGET overrides that development target. Configure production routing separately.

## Commands

- npm run typecheck (also npm run lint): TypeScript checking.
- npm run build: type-check, then production output in dist. CI runs this.
- npm run preview: local build preview.

## Notes

- Never embed payment gateway credentials or Supabase service-role keys in browser code; only public values belong in `VITE_*` variables.
- Organizer-written HTML (event descriptions) must go through `src/lib/sanitizeHtml.ts` before any `dangerouslySetInnerHTML` or `innerHTML`.
- The Content-Security-Policy and caching headers are in `vercel.json`. A new third-party script, font, image or API host must be added there or the browser blocks it.
- The interface is in Lao and English (`src/context/LanguageContext.tsx`).
