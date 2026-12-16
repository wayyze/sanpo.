# Account preview setup (V0.3)

This development branch is intentionally disabled by default until a dedicated Supabase project is configured. Do not merge until the end-to-end tests below pass. Production remains on main.

1. Create a free Supabase project. In SQL Editor run `supabase/001_accounts.sql` once.
2. In Authentication > URL Configuration set the Site URL to https://sanpo.wayyzebaig.workers.dev/ and add the exact HTTPS preview URL to allowed redirects. Never use broad wildcard production redirects.
3. Enable the email provider and keep email confirmation enabled. Set a minimum password length of 12. Configure custom SMTP for public signups and recovery; built-in SMTP is restricted to project team emails.
4. From the project Connect dialog/API Keys copy only Project URL and the **publishable** key (sb_publishable_...). Set them in public/js/auth.config.js on this branch. Never commit a secret, service_role key, database password, OAuth client secret, or SMTP credentials.
5. Optional Google login: configure the Google provider in Supabase and Google's OAuth console, including the callback URL shown by Supabase. Only then change googleEnabled to true.
6. Open the Cloudflare preview URL (not production). Register two distinct test accounts, verify confirmation, login, logout and password reset. Test guest data isolation and explicit guest import. Create a task, goal and focus session, save cloud backup, then restore on a different device. Try to read and update another user's row using the signed-in client; it must fail or return zero rows. Test guest access with no session, expired sessions, and concurrent cloud backups. Check mobile and offline behavior.
7. Publish a privacy notice and implement account deletion before public rollout; verify abuse controls and production email delivery. Do not merge before these checks.

## Scope
Email/password auth, optional Google provider integration, account-specific browser storage, explicit guest copy, manual cloud backup and restore with revision conflict protection. The timer stays device-local; users must finish/reset before restoring or importing. Automatic syncing now runs after local edits, on sign-in, when coming online, and every 15 seconds while visible. Concurrent edits stop syncing instead of being merged or overwritten. Export local data before explicitly restoring cloud data. Account caches are not encrypted and remain in local browser storage after sign-out. Do not use shared devices for sensitive data. Users can export a JSON backup through Preferences. Account deletion UI and live integration/security testing are pending.

## Automatic sync preview checks
Run `node tests/sync-core.test.js`. On the deployed preview, sign in on two independent browsers, create tasks and goals, confirm auto-save and auto-restore, test offline reconnect, concurrent edits and active timer/unsaved modal protection. For conflicts export local JSON before restoring. Same-origin tabs are conservatively paused on conflicting storage changes. The running timer is excluded. Do not merge to production before end-to-end and row isolation tests pass.
