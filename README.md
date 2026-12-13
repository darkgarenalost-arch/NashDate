# NashDate

A privacy-first dating platform foundation for adults who currently live in Nashik, Maharashtra. The frontend is static HTML, CSS and vanilla JavaScript. Supabase provides Auth, PostgreSQL and Storage; Cloudflare Pages serves the static site.

## Cloudflare Pages

- Framework preset: **None**
- Build command: leave blank
- Build output directory: `/` (repository root)
- Production branch: `main`

`index.html` is the current landing page. Configure Google OAuth and the final production redirect URL in Supabase before enabling sign-in.

## Supabase project

The repository is linked to project `zdeetvdgzeeizezrinfv` in `ap-south-1`. The first migration creates a private profile foundation and has been applied. `js/config/supabase.js` contains only the public project URL and publishable key. The Google client secret and any service-role key must never be committed.

Apply subsequent migrations with the Supabase CLI after reviewing them:

```powershell
supabase link --project-ref zdeetvdgzeeizezrinfv
supabase db push --remote
```

See [architecture](docs/ARCHITECTURE.md) and [deployment notes](docs/DEPLOYMENT.md) for privacy boundaries and remaining setup.

## Current scope

The landing page and Supabase project connection are in place. This is not yet a complete dating application: Google OAuth credentials/provider setup, eligibility and terms onboarding, discovery, private photo delivery, likes, matches, chat, reports, administration and critical direct-API security tests remain to be built.
