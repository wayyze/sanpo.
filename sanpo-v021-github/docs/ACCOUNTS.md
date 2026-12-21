# V0.3 — Account preview and public release gate

Production stays on main. The development branch uses the dedicated Supabase project already configured for preview. Do not merge until the live checks below pass.

## Owner setup remaining

1. Keep email confirmation enabled; minimum password length 12. In Supabase Authentication > URL Configuration, retain the exact production site URL and add the exact stable HTTPS preview URL; never use broad wildcard production redirects.
2. Configure custom SMTP in the Supabase Authentication settings before inviting public users. Choose an email provider, verify the sender/domain, configure SMTP directly in Supabase, and disable email-link tracking if the provider rewrites single-use links. Review rate limits and abuse protection. Do not commit credentials. Test confirmation and password recovery to addresses outside the project team.
3. Google login is optional: follow [GOOGLE_AUTH.md](GOOGLE_AUTH.md). Leave googleEnabled false until provider setup and live tests succeed.
4. Account deletion: follow [ACCOUNT_DELETION.md](ACCOUNT_DELETION.md). Leave deleteEnabled false until the migration and Edge Function are deployed and tested with disposable accounts. No administrative keys in browser code.
5. Publish a privacy notice and support contact. Review retention, shared-device storage, email delivery, abuse controls and mobile behavior before public signups.

## Preview functionality

Email/password signup, confirmation, sign-in, sign-out and password recovery; account-specific browser storage; explicit guest import; automatic sync with revision conflict protection; manual restore and JSON export. Automatic sync runs after edits, at sign-in, when online and periodically while visible. A running timer is device-local. Concurrent edits block sync rather than overwrite either workspace. Export local JSON before restoring. Local account caches are not encrypted; sign-out defaults to clearing the current account cache and requires an explicit acknowledgement of unsynced-work risk. Retaining cache is an explicit choice on a trusted device. Other devices, exported files and provider backups are not erased by sign-out. Account deletion requires a recent authenticated session and explicit typed confirmation, and removes auth plus the cloud workspace using the existing foreign-key cascade. Deletion remains disabled until the server setup is complete.

## Automated checks (no real user data)

From sanpo-v021-github:
- node tests/sync-core.test.js
- node tests/google-oauth.test.js
- node tests/account-recovery.test.js
- node tests/account-privacy.test.js
- node tests/delete-account.test.js

These check pure reconciliation, mock auth flows, cache removal and deletion authorization. They do NOT prove the deployed backend, actual emails or real device sync work.

## Live preview test matrix (do not skip)

Use two disposable, confirmed accounts, different browser profiles or devices. Never use your main account for deletion testing.

- Register, confirm email, sign in/out, recover a password from the email in the initiating browser, sign in with the new password, and verify old password fails.
- Guest workspace stays separate; explicit guest copy creates a distinct account workspace. On shared-device sign-out, export backup if needed, select clear, acknowledge and verify the account cache is absent. Guest data remains; signing back in restores cloud workspace. Explicit keep-cache choice retains unsynced work. Test another open tab and offline sign-out behavior.
- Create a task, goal and focus session on device A, verify sync and restore on device B. Edit B and confirm A receives changes; offline edit/reconnect; conflicting edits preserve local work rather than silently overwrite. Verify active timer and unsaved form protect against remote pull. Confirm JSON export works.
- Verify own row reads and cross-account read/update denial for both accounts, guest denial, and expired/revoked-session behavior. Optional live Node test: set SANPO_RUN_LIVE_TESTS=1 and SANPO_TEST_EMAIL_A, SANPO_TEST_PASSWORD_A, SANPO_TEST_EMAIL_B, SANPO_TEST_PASSWORD_B in your local shell/environment (never commit or share credentials), then run node tests/live-rls.test.js. Both accounts must have synced their own disposable workspace. The script tests own reads and attempts cross-account reads and same-value revision updates without intentionally changing rows.
- Test account deletion with disposable accounts only: see ACCOUNT_DELETION.md. Ensure a second account and guest data survive.
- Check keyboard navigation, phone/tablet layout and browser-specific audio/timer/PDF behavior.

Only after all checks pass: review and merge draft PR into main; confirm Cloudflare production deployment; re-test production registration, recovery and sync. Update README/version.
