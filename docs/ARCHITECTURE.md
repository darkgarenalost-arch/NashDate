# NashDate architecture

## Runtime

- Static HTML and CSS with browser-native ES modules. Cloudflare Pages serves the site; no Node backend or frontend framework is required.
- Supabase Auth is intended to use Google OAuth with PKCE. The frontend contains only the project URL and publishable key. The Google provider still needs owner credentials and setup.
- PostgreSQL is the source of truth. RLS is enabled on every application table. Sensitive profile data is not directly selectable by members; discovery and matched-profile views use separate RPCs.
- Profile photos live in a private Storage bucket. The database reserves photo slots under a profile lock and caps active photos at three. The deployed member-photo proxy forwards the user's JWT to Storage so RLS can recheck eligibility, moderation state, ownership, and block relationships for each fetch. The frontend uses the proxy, which returns no-store responses; authenticated image reads still need verification after Google OAuth is configured.
- Supabase Realtime carries message events, with periodic message refresh as a fallback when a browser misses an event. Database access is scoped to active match participants, and message writes/reads use constrained RPCs.
- Insert triggers enforce per-account rolling limits for likes, passes, messages, reports and photo uploads. Supabase Auth signup limits and CAPTCHA still need configuration.
- Account deletion is deployed as a Google-only Edge Function. It removes private photos, anonymizes the profile, then deletes the Auth identity so dependent application rows cascade. Its JWT gate and Cloudflare Pages CORS preflight passed; authenticated deletion still needs an integration test.

## Privacy boundary

Discovery RPC output contains only the public application ID, first-name initial, age, relationship intention and authorized photo paths. Full name, profession, education, bio and interests come from a separate RPC that checks an active mutual match and block status. Direct table reads use RLS and explicit grants. Anonymous REST requests to profile/social tables and the discovery RPC were checked against the connected project and returned HTTP 401.

## Applied migrations

1. **Identity and eligibility:** internal auth UUID, unique random public ID, adult date-of-birth constraint, Nashik self-declaration, consent timestamps, profile lifecycle and owner-only profile access.
2. **Photos and social features:** private photo metadata and bucket, transactional photo reservation, narrow discovery/matched RPCs, likes/passes, unique mutual matches, blocks, messages, reports and verification metadata. The verification table is a future integration point; no provider or review UI is wired.
3. **Primary photo activation:** profile activation requires an approved primary photo.
4. **Google identity gate:** profile activation additionally requires the authenticated Google provider; pending photo reservations can be cancelled after upload failure.
5. **Admin moderation:** server-checked dashboard counts, report listing/resolution, account status actions and audited on-demand reported-message retrieval.
6. **Message scope:** reported message text is available only while its report is open or under review; the private admin-role helper has no client execute grant.
7. **Activity limits:** inserts for likes, passes, messages, reports and photos use per-user rolling-window limits.
8. **Discovery and photo controls:** a gender-filtered narrow discovery RPC and database-ordered primary/reorder operations. Photo reports can be reviewed, hidden or restored by admins; reported-image access is audited and uses a short-lived signed URL function, while member photo access uses a per-request authorized proxy.
9. **Admin member review:** privileged member search, account status changes, suspicious-account signals, and audit-log reads are performed through role-checked RPCs. Suspicious-account signals are advisory and do not trigger automatic restrictions. Suspended, banned, and deleted profiles lose admin RPC access even if a role row remains.
10. **Pass recovery:** a member can undo only their latest eligible pass. The RPC returns discovery-safe fields and photo paths, and synchronizes with pass writes. Admin re-show clears pass rows directed at one profile, records the count and note in the audit log, and leaves block/compatibility rules in force.

All twenty-one migrations are applied to the linked production project. New public profile IDs use 80 cryptographically random bits and a database uniqueness constraint. Pausing hides users from new discovery but leaves their active mutual matches and chats usable; suspended/banned accounts cannot read matched profiles or messages. Changes must be made through new reviewed migrations and pushed intentionally.

## Not implemented yet

The admin dashboard supports report resolution, member search, account suspension/ban/reinstatement, a 30-day aggregate activity chart, an audit-log viewer, and audited on-demand access to reported message text and photos. Role management UI, CAPTCHA, signup abuse controls beyond account-scoped database write limits, banned-identity prevention, and a complete test suite using authenticated test accounts remain unimplemented. Do not treat the site as production-ready until those controls and launch configuration are completed and verified.
