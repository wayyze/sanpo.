# Account deletion — deploy and test (owner)

The frontend deletion button is OFF by default (deleteEnabled: false). This avoids offering a destructive workflow before the backend is ready.

## Setup

1. In the existing dedicated sanpo Supabase project's SQL Editor, run the contents of [002_deletion_session.sql](../supabase/002_deletion_session.sql). It adds a narrowly scoped active-session check callable only by the service role. It deletes no data. Keep the existing 001_accounts.sql schema and its owner-only RLS policies.
2. In Edge Functions, create a function named `delete-account` using [index.ts](../supabase/functions/delete-account/index.ts) as the complete source. Keep JWT verification enabled. The function additionally verifies the user's token against Auth, checks verified claims, requires a recent sign-in (10 minutes), confirms the session still exists, then deletes only that verified user's account. Supabase supplies SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to the server environment. Do not paste them into browser code or GitHub.
3. In Edge Function Secrets add SANPO_ALLOWED_ORIGINS with the exact stable Cloudflare preview origin (scheme + hostname, no trailing slash; comma-separated only if more than one). Production origin is explicitly included in the code. No wildcard origins. When a custom domain is connected, add its exact origin.
4. Deploy the function; verify OPTIONS (CORS) on preview and no-token requests fail. Then change deleteEnabled to true ONLY on the development branch. Do not merge until all tests pass.

## Live checklist

Use only disposable test accounts. Always export test data first if you need it.

- Confirm Delete account is unavailable to guests and disabled by config until explicitly enabled.
- Sign in recently, create and sync sample data; open Delete account in Profile. Cancel or type a wrong confirmation: nothing changes. Type DELETE and confirm only when ready.
- For an old session, the server refuses deletion; sign out and sign in again within ten minutes. Missing/invalid token, tampered user ID and a revoked session must fail.
- Delete test account A; confirm UI returns to guest and local keys for A are gone. Confirm account A cannot sign in and auth/users + sanpo_workspaces rows are gone. Account B and guest data must remain unchanged.
- Verify a second browser cannot refresh the deleted account or recreate its row. Already-issued tokens can remain valid until expiry, but the deleted user's workspace is removed by cascade and its foreign key prevents recreating a row for the deleted user.
- Test function unreachable/error: never claim deletion succeeded; retain local workspace. If deletion was actually completed but the connection failed before a response, check the auth user and cloud row before further action; support can help. Other devices may retain their own caches, and exports/provider backups or audit logs may have separate retention.

## References

- https://supabase.com/docs/reference/javascript/auth-admin-deleteuser
- https://supabase.com/docs/guides/auth/managing-user-data
- https://supabase.com/docs/guides/functions/auth
- https://supabase.com/docs/guides/functions/quickstart-dashboard
