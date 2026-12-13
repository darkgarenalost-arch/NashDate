# Configuration and deployment

## Supabase and Google OAuth

The repository is linked to project `zdeetvdgzeeizezrinfv` (`ap-south-1`), and migrations `202612130001`–`202612130007` are already applied. The browser configuration uses the project URL and publishable key from `js/config/supabase.js`. No service-role key belongs in this repository.

Google OAuth credentials have not been created yet. Before launching:

1. Create a Google OAuth client for a web application in Google Cloud Console.
2. Add the Supabase Auth callback URL shown in the Supabase Google provider settings to the Google client's authorized redirect URIs.
3. Enter the Google client ID and client secret directly in Supabase Auth → Providers → Google. Do not paste the secret into this repository or a chat.
4. Enable Google and disable Email, Phone and Anonymous providers so Google is the only authentication method.
5. Add localhost during development and the final Cloudflare site origin to Supabase Auth's redirect URL allowlist. Set the production Site URL after Cloudflare provides the `pages.dev` or custom-domain URL.
6. Test a new Google sign-in, callback, onboarding, sign-out and sign-in again before opening the site to members.

The app checks that the Supabase session provider is `google`; the database also blocks non-Google profile activation.

The `delete-account` Edge Function is ready in `supabase/functions/delete-account/`. After hosted deployment is approved, deploy with `supabase functions deploy delete-account --project-ref zdeetvdgzeeizezrinfv`. Supabase supplies its secret key only inside the Edge Function runtime. If you use a custom domain, configure the `ALLOWED_ORIGINS` function secret with its exact origin. After deployment, run `node tests/edge-function-auth-smoke.mjs`, then test full deletion with a disposable Google account.

After OAuth is active, assign the first operator role using the owner-only instructions in `ADMIN.md`. Then test access to `/admin/` with an unprivileged account and the administrator account.

## Cloudflare Pages

- Framework preset: **None**
- Build command: blank
- Build output directory: repository root (`/`)
- Production branch: `main`

Use the GitHub repository `darkgarenalost-arch/NashDate`. Cloudflare Pages should serve `index.html` directly. Add the deployed origin to Supabase Auth redirects and enable HTTPS.

## Before public launch

The current build is a working foundation, not production-ready. Finish and verify admin authorization/dashboard and moderation, photo review, account deletion after Edge Function deployment, CAPTCHA/signup abuse controls, authenticated direct-API security tests, operator contact information and legal review. See `SECURITY.md` for the tested boundary and outstanding checks.
