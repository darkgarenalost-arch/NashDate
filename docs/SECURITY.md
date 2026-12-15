# Security status and checks

## Implemented controls

- Public profile IDs are separate from internal auth UUIDs. Profile tables are RLS-protected and directly readable only by their owner.
- Discovery returns only a first initial, age, relationship intention and approved photo paths. Other full profile details require an active mutual match and no block.
- Social tables deny direct client writes. Likes and matching run in transactional RPCs; match pairs are unique.
- Messages can be selected only by active match participants and can be inserted/read through match-checked RPCs. Blocks close active matches and prevent later discovery or messaging.
- The `profile-photos` bucket is private, has an image/WebP allowlist and size cap, and uses storage policies for upload, authorized reads, and removal. Member delivery uses the deployed `profile-photo` Edge proxy to recheck Storage policies on each fetch and return no-store responses. Authenticated image reads need integration testing after Google OAuth is configured.
- RLS is enabled for profiles, photos, likes, passes, matches, blocks, messages, reports, verification records, admin roles and audit logs.
- A trigger prevents profile activation unless the caller is Google-authenticated and has an approved primary photo.
- Paused profiles are excluded from new discovery while active matched users retain existing profile, photo, and chat access. Suspended, banned, and deleted accounts fail matched-profile, photo, and message authorization checks.
- Admin RPCs check `admin_roles` on every call. Report decisions and account actions create audit rows. Reported message text is returned only for an open/reviewing report, on demand, with a read audit entry.
- Database triggers cap likes at 100/hour, passes at 200/hour, messages at 30/minute, reports at 10/day and uploaded-photo attempts at 10/day, per account.

## Checks performed on the connected project

`supabase migration list --remote` confirmed migrations `202612130001` through `202612130017` are applied. New public profile IDs contain 80 cryptographically random bits and are backed by a unique database constraint. A read-only catalog query confirmed RLS is enabled on each application table listed above. Direct unauthenticated Supabase REST requests using the public publishable key returned HTTP 401 for those tables, discovery/matched-profile RPCs, and the admin RPCs, including the member-review, analytics, and audit functions.

Repeat the anonymous API check from the repository root:

```powershell
node tests/anonymous-api-smoke.mjs
```

These anonymous checks do not prove protections for an authenticated malicious member. Before public launch, add and run tests with two or more disposable authenticated accounts for: pre-match field exclusion, mutual-match gating, simultaneous likes, direct REST profile reads, private signed-photo access, fourth-photo races, cross-match message access, block/unmatch behavior, report confidentiality, admin privilege escalation, suspension, and deletion/storage cleanup.

## Known gaps

- The admin dashboard supports member search, audited account status actions, a 30-day aggregate activity chart, an audit-log viewer, and an advisory suspicious-account queue based on multiple open reports, high like volume, and repeated long profile biographies with matching gender and date of birth. These signals do not automatically suspend accounts. Role management UI remains absent. Seed the first admin only through the owner-only process in `docs/ADMIN.md`.
- Members can undo their latest eligible pass through a discovery-safe RPC. Administrators/moderators can clear pass decisions targeting one member; the RPC records the affected count and note in the audit log. Blocks and compatibility/eligibility checks remain enforced.
- Uploaded images are automatically approved until someone reports them; there is no proactive photo moderation queue.
- Account deletion is deployed. An unauthenticated request returns HTTP 401 and a `pages.dev` CORS preflight returns HTTP 200. The authenticated deletion path has not been integration-tested because Google OAuth is not configured.
- Admin audit records retain the actor's public NashDate ID while the internal Auth UUID is nulled on account deletion; target IDs are removed when the target profile is deleted.
- Reported-photo review and hide/restore RPCs are deployed and administrator-checked. The signed-photo Edge Function is deployed with JWT verification; its unauthenticated request and Cloudflare Pages preflight checks pass.
- Member-photo delivery uses the deployed `profile-photo` Edge Function so Storage RLS is checked on each fetch. Its unauthenticated request returns HTTP 401 and Cloudflare Pages preflight passes; authorized reads and immediate block enforcement need authenticated integration tests.
- No CAPTCHA, signup/IP/device activity rate limiting, duplicate-image/repeated-profile detection, or banned-identity prevention is implemented. Database write limits are account-scoped.
- Verification records are a schema placeholder. There is no selfie/liveness provider or verified badge flow.
- No authenticated-user security tests have been run. Anonymous API results alone are not a production security sign-off.
- Google OAuth is not configured. Email, Phone and Anonymous sign-in are disabled; no sign-in provider is currently enabled. Configure Google and verify it is the only enabled provider before launch.

Never commit a Supabase service-role key, Google OAuth client secret, access token or `.env` file. The browser publishable key is public by design and depends on RLS for protection.
