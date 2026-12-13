# Configuration and deployment

## Supabase

1. The repository is connected to project `zdeetvdgzeeizezrinfv`; `js/config/supabase.js` contains the project URL and publishable key. That key is public by design; security depends on RLS. Never use a service-role key here.
2. Set the Google OAuth client credentials in Supabase Auth provider settings; never place the Google client secret in the browser.
3. Add the local and production site origins to Supabase Auth redirect URL allowlists. Set the production Site URL after Cloudflare gives you the final URL.
4. Enable Google, then disable Email, Phone and Anonymous sign-in so Google is the only provider.
5. The foundation SQL migration is applied. Apply future reviewed migrations before enabling their user-facing features.
6. Add the eventual Cloudflare Pages production URL and preview URLs to Supabase Auth's redirect allowlist.

## Cloudflare Pages

Deploy the repository as a static site with the repository root as the output directory. No build command is required. Configure a custom domain and add its exact origin to Supabase Auth. Turn on HTTPS. Keep Supabase schema migrations in source control and apply them through a controlled deployment workflow.

## Current foundation limit

The Supabase project settings and owner-only profile migration are connected. Google OAuth remains disabled until its Google client credentials are entered in Supabase. Consent UI/persistence, onboarding, dating features and production security tests are not yet implemented.
