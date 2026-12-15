# Administrator access

The dashboard at `/admin/` uses the normal Google login. Every dashboard RPC checks the caller's `admin_roles` row in PostgreSQL. The frontend does not grant or assume privileges.

## Assign the first administrator

After Google OAuth is configured and the operator has signed in once:

1. In the Supabase dashboard, open **Authentication → Users** and copy the operator's internal user UUID.
2. In **SQL Editor**, run the following after replacing the placeholder with that UUID:

```sql
insert into public.admin_roles (user_id, role)
values ('YOUR_AUTH_USER_UUID', 'admin');
```

This one-time role grant is an owner-only database action. Never expose `admin_roles` to ordinary client reads or allow browser-side role changes.

The dashboard supports registration/activity counts and a daily 30-day trend for registrations, likes, matches, messages, and reports; report review status; member search by public ID/name; account suspension/ban/reinstatement; reported photo hide/restore; audited on-demand access to reported messages and photos; and a re-show action that clears pass decisions targeting a selected profile. The re-show action records the cleared count and moderator note in the audit log. It does not bypass blocks, account status, or members' discovery preferences. The suspicious-account queue flags multiple open reports, unusually high like volume, and exact long biography reuse when gender and date of birth also match. These are review signals only and never automatically restrict an account. The member search and audit-log viewer do not expose email, OAuth subject, or internal auth UUIDs. Photo URLs expire after 60 seconds. Every review access and action is written to `admin_audit_logs`; deletion preserves only the actor's public NashDate ID while removing its Auth UUID reference. Suspended, banned, and deleted profiles cannot use admin RPCs even if their role row remains.

Role management UI and additional analytics are not implemented. Seed the first admin only through the owner-only process in this document. A reported message is no longer readable through the moderation RPC once its report is resolved or dismissed. The `admin-reported-photo` function is a separate audited flow that mints the moderator's short-lived image URL.
