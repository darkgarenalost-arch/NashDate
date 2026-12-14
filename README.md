# NashDate

NashDate is a mobile-first dating platform foundation for adults who currently live in Nashik, Maharashtra. The site uses static HTML, CSS and vanilla JavaScript. Supabase provides Google OAuth, PostgreSQL, private photo storage and Realtime; Cloudflare Pages serves the frontend.

## What is implemented

- Responsive landing page, onboarding, profile editing, private photos with reorder/enlarged view/report actions, profile pause and discovery filters including gender.
- Supabase migrations for eligibility, privacy-limited discovery, likes, atomic mutual matches, blocks, text chat, reports, private storage and a server-authorized moderation dashboard.
- Admin member search, suspend/ban/reinstate actions, and an audited action log use server-side role-checked RPCs.
- The deployed member-photo proxy rechecks Storage policies on each fetch; the frontend uses it for private, no-store photo delivery.
- Discovery returns only public ID, first initial, age, relationship intention and approved photo paths. A separate RPC requires an active mutual match before returning other private profile details.
- RLS is enabled on every application table. The anonymous REST smoke check and migration status are described in `docs/SECURITY.md`.

## Launch status

This repository is **not ready for public launch yet**. Google OAuth credentials have not been created/configured. The admin dashboard includes report actions, member search and audit history. Account deletion, reported-photo review and per-request member-photo delivery Edge Functions are deployed with JWT verification. Unauthenticated and Cloudflare Pages CORS checks pass; authenticated photo/deletion flows need testing after Google OAuth setup. Signup CAPTCHA, identity abuse prevention and authenticated-user security tests are also incomplete. New photos are approved by the upload flow until reported; proactive photo review is not implemented. The legal pages are drafts and need the operator's support/contact details and review before public use.

## Deploy to Cloudflare Pages

- Framework preset: **None**
- Build command: leave blank
- Build output directory: repository root (`/`)
- Production branch: `main`

Before enabling sign-in, complete the Supabase and Google setup in `docs/DEPLOYMENT.md`. Supabase project URL and browser-safe publishable key are in `js/config/supabase.js`; never put a service-role key or Google client secret in browser files.

## Database

The repository is linked to Supabase project `zdeetvdgzeeizezrinfv` in `ap-south-1`. Migrations `202612130001` through `202612130017` are applied to that project. Pausing hides a member from new discovery while preserving their existing matches and chats; suspended accounts lose matched-profile and message access. To check migration status:

```powershell
supabase migration list --remote
```

Read `docs/ARCHITECTURE.md`, `docs/SECURITY.md`, `docs/ADMIN.md`, and `docs/DEPLOYMENT.md` before changing production settings or migrations.
