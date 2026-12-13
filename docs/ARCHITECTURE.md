# NashDate architecture

## Foundation

- Static HTML and CSS with browser-native ES modules. Cloudflare Pages serves the site; no Node backend or frontend framework is required.
- Supabase Auth uses Google OAuth only with PKCE. The browser receives only the Supabase project URL and publishable anon key; never put a service-role key in this project.
- PostgreSQL is the source of truth. RLS is enabled on every application table. Public/discovery data is returned through narrow RPCs, while matched profile detail is returned only after checking an active mutual match and blocks.
- Supabase Storage keeps profile images in a private bucket. Upload, signed delivery, deletion and three-photo enforcement are authorized in the database/storage policies and RPCs; client validation is supplementary.
- Supabase Realtime carries messages only after PostgreSQL authorization. Inserts and reads remain constrained by active match membership and blocks.
- Admin actions use database roles and server-side/RLS checks, with an append-only audit trail. Moderation access to message content is narrow and audited.

## Privacy boundary

Before matching, discovery responses may contain only public application ID, first-name initial, age and authorized photo delivery references. Full name, work, education, bio, interests, intention, email, Google subject and internal IDs stay out of discovery responses. A separate matched-profile RPC validates mutual active match and block state before returning approved details. Direct REST requests must be covered by the same grants and RLS; hiding fields in the UI is not a security control.

## Suggested migration sequence

1. **Identity and eligibility:** profile identity keyed by `auth.users.id`, unique random public ID, consent timestamps/version, adult and Nashik self-declarations, allowed enums, lifecycle status, updated-at trigger. No email or Google subject copied into profile data.
2. **Photos and integrity:** private photo metadata, owner/order uniqueness, no more than three active rows enforced transactionally, moderation status, private bucket policies, verification metadata, signup/activity risk signals with minimal retention.
3. **Discovery and interactions:** likes and passes with directional unique constraints; block edges; narrow discovery and incoming/outgoing-like RPCs that exclude inactive, blocked and ineligible accounts.
4. **Matches:** canonical sorted pair uniqueness, atomic like-and-match RPC, unmatch state and timestamps, participant-only reads.
5. **Messaging and reports:** participant-scoped message policies and Realtime, unread/read markers, reports for profiles/photos/messages, private report access.
6. **Administration and lifecycle:** server-authorized admin roles, audited moderation RPCs and narrowly scoped analytics, suspension/ban/reinstatement, account deletion/anonymization and storage cleanup.

Each migration should include explicit grants/revokes and policy tests. Do not enable client table access until its RLS and direct API behavior are reviewed.
