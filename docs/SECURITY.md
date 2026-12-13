# Security status and checks

## Implemented controls

- Public profile IDs are separate from internal auth UUIDs. Profile tables are RLS-protected and directly readable only by their owner.
- Discovery returns only a first initial, age and photo paths. Full profile detail requires an active mutual match and no block.
- Social tables deny direct client writes. Likes and matching run in transactional RPCs; match pairs are unique.
- Messages can be selected only by active match participants and can be inserted/read through match-checked RPCs. Blocks close active matches and prevent later discovery or messaging.
- The `profile-photos` bucket is private, has an image/WebP allowlist and size cap, and uses storage policies for upload, signed read and removal.
- RLS is enabled for profiles, photos, likes, passes, matches, blocks, messages, reports, verification records, admin roles and audit logs.
- A trigger prevents profile activation unless the caller is Google-authenticated and has an approved primary photo.

## Checks performed on the connected project

`supabase migration list --remote` confirmed migrations `202612130001` through `202612130004` are applied. A read-only catalog query confirmed RLS is enabled on each application table listed above. Direct unauthenticated Supabase REST requests using the public publishable key returned HTTP 401 for those tables and for `get_discovery_profiles`.

Repeat the anonymous API check from the repository root:

```powershell
node tests/anonymous-api-smoke.mjs
```

These anonymous checks do not prove protections for an authenticated malicious member. Before public launch, add and run tests with two or more disposable authenticated accounts for: pre-match field exclusion, mutual-match gating, simultaneous likes, direct REST profile reads, private signed-photo access, fourth-photo races, cross-match message access, block/unmatch behavior, report confidentiality, admin privilege escalation, suspension, and deletion/storage cleanup.

## Known gaps

- No admin dashboard, privileged moderation functions, report resolution or audit-logged access to reported messages exists yet. `admin_roles` and `admin_audit_logs` are protected schema foundations only.
- Uploaded images are automatically marked approved; there is no photo moderation queue or review action.
- No CAPTCHA, signup/activity rate limiting, duplicate-image/repeated-profile detection, or banned-identity prevention is implemented.
- Verification records are a schema placeholder. There is no selfie/liveness provider or verified badge flow.
- Account deletion and storage cleanup are not implemented.
- No authenticated-user security tests have been run. Anonymous API results alone are not a production security sign-off.
- Google OAuth is not configured. Auth currently has Email enabled and Google disabled; set up Google and disable Email, Phone and Anonymous providers before launch.

Never commit a Supabase service-role key, Google OAuth client secret, access token or `.env` file. The browser publishable key is public by design and depends on RLS for protection.
