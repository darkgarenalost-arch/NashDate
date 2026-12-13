# NashDate architecture

## Runtime

- Static HTML and CSS with browser-native ES modules. Cloudflare Pages serves the site; no Node backend or frontend framework is required.
- Supabase Auth is intended to use Google OAuth with PKCE. The frontend contains only the project URL and publishable key. The Google provider still needs owner credentials and setup.
- PostgreSQL is the source of truth. RLS is enabled on every application table. Sensitive profile data is not directly selectable by members; discovery and matched-profile views use separate RPCs.
- Profile photos live in a private Storage bucket. The database reserves photo slots under a profile lock, caps active photos at three, and issues five-minute signed delivery links only to eligible, unblocked members. Previously issued links remain usable until their short expiry; an actual moderation workflow remains unimplemented.
- Supabase Realtime carries message events. Database access is scoped to active match participants, and message writes/reads use constrained RPCs.

## Privacy boundary

Discovery RPC output contains only the public application ID, first-name initial, age and authorized photo paths. Full name, profession, education, bio, interests and relationship intention come from a separate RPC that checks an active mutual match and block status. Direct table reads use RLS and explicit grants. Anonymous REST requests to profile/social tables and the discovery RPC were checked against the connected project and returned HTTP 401.

## Applied migrations

1. **Identity and eligibility:** internal auth UUID, unique random public ID, adult date-of-birth constraint, Nashik self-declaration, consent timestamps, profile lifecycle and owner-only profile access.
2. **Photos and social features:** private photo metadata and bucket, transactional photo reservation, narrow discovery/matched RPCs, likes/passes, unique mutual matches, blocks, messages, reports and verification metadata. The verification table is a future integration point; no provider or review UI is wired.
3. **Primary photo activation:** profile activation requires an approved primary photo.
4. **Google identity gate:** profile activation additionally requires the authenticated Google provider; pending photo reservations can be cancelled after upload failure.

All four migrations are applied to the linked production project. Changes must be made through new reviewed migrations and pushed intentionally.

## Not implemented yet

There is no admin dashboard or moderation console, report-resolution/admin RPC, photo review workflow, account deletion/anonymization, CAPTCHA, signup/activity rate limiting, banned-identity prevention, or complete test suite using authenticated test accounts. Do not treat the site as production-ready until those controls and launch configuration are completed and verified.
