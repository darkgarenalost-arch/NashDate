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

The current dashboard supports registration/activity counts, report review status, account suspension/ban/reinstatement and audited on-demand reading of an open/reviewing reported message. Every action is written to `admin_audit_logs`.

Photo report review, photo takedown/restore, user search, analytics, role management UI and audit-log viewer are not implemented. A reported message is no longer readable through the moderation RPC once its report is resolved or dismissed.
