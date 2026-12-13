# Configuration and deployment

## Supabase and Google OAuth

The repository is linked to project `zdeetvdgzeeizezrinfv` (`ap-south-1`), and migrations `202612130001`–`202612130015` are already applied. The browser configuration uses the project URL and publishable key from `js/config/supabase.js`. No service-role key belongs in this repository.

Google OAuth credentials have not been created yet. Email, Phone and Anonymous sign-in are disabled in Supabase; currently no sign-in provider is enabled. Before launching:

1. Create a Google OAuth client for a web application in Google Cloud Console.
2. Add the Supabase Auth callback URL shown in the Supabase Google provider settings to the Google client's authorized redirect URIs.
3. Enter the Google client ID and client secret directly in Supabase Auth → Providers → Google. Do not paste the secret into this repository or a chat.
4. Enable Google and verify Email, Phone and Anonymous providers remain disabled so Google is the only authentication method.
5. Add localhost during development and the final Cloudflare site origin to Supabase Auth's redirect URL allowlist. Set the production Site URL after Cloudflare provides the `pages.dev` or custom-domain URL.
6. Test a new Google sign-in, callback, onboarding, sign-out and sign-in again before opening the site to members.

The app checks that the Supabase session provider is `google`; the database also blocks non-Google profile activation.

The `delete-account` Edge Function in `supabase/functions/delete-account/` is deployed with JWT verification enabled. Supabase supplies its secret key only inside the Edge Function runtime. The unauthenticated smoke test and `pages.dev` CORS preflight pass. If you use a custom domain, configure the `ALLOWED_ORIGINS` function secret with its exact origin. Once Google OAuth is configured, test full deletion with a disposable Google account.

The `admin-reported-photo` Edge Function is deployed with JWT verification and uses the same runtime secret and origin handling. It verifies the administrator through a database RPC that writes an audit row before minting a 60-second signed image URL. Its unauthenticated request and Cloudflare Pages preflight checks pass.

The `profile-photo` Edge Function source is in the repository, but it is not deployed and its frontend integration is not yet published. It must be deployed with JWT verification before publishing the updated frontend. It downloads each object using the member's JWT so Storage RLS checks current eligibility and block state on each fetch; responses are `no-store`. Authenticated image reads need verification after Google OAuth is configured.

After OAuth is active, assign the first operator role using the owner-only instructions in `ADMIN.md`. Then test access to `/admin/` with an unprivileged account and the administrator account.

## Cloudflare Pages

- Framework preset: **None**
- Build command: blank
- Build output directory: repository root (`/`)
- Production branch: `main`

Cloudflare Pages reads the repository's `_headers` file for browser security headers. The Content Security Policy permits the Supabase project, Realtime WebSockets, the Supabase SDK on `esm.sh`, and the Google Fonts used by the landing page. Review it if any external asset or service is added.

Use the GitHub repository `darkgarenalost-arch/NashDate`. Cloudflare Pages should serve `index.html` directly. Add the deployed origin to Supabase Auth redirects and enable HTTPS.

## Before public launch

The current build is a working foundation, not production-ready. Complete Google OAuth setup, test account deletion after Google setup, add CAPTCHA/signup abuse controls, run authenticated direct-API security tests, add operator contact information and complete legal review. See `SECURITY.md` for the tested boundary and outstanding checks.
