# Google sign-in — setup and release checklist

Supabase OAuth uses PKCE, requests Google account selection, and rejects unexpected authorization destinations. The feature remains disabled until the provider is configured. No Google client secret belongs in this public repository.

## One-time owner configuration

1. Open https://console.cloud.google.com/auth/overview, select or create project **sanpo**, configure branding and external audience, and supply your support/contact email. Keep testing status initially if available and add your own account as a test user if required.
2. In Clients, create an OAuth web application named **sanpo. Web**. Authorized JavaScript origin: `https://sanpo.wayyzebaig.workers.dev`. Add the exact stable development preview origin shown in the Cloudflare dashboard if needed. No wildcard origins. Authorized redirect URI: `https://dnycumbernxetyvkwcse.supabase.co/auth/v1/callback`. No trailing slash.
3. In Supabase Authentication > Sign In / Providers > Google, enable Google and paste the client ID and secret directly into the dashboard. Keep skip nonce checks disabled if shown. Do not paste secret credentials into ChatGPT or GitHub.
4. Under Supabase Authentication > URL Configuration, keep the production Site URL. Add the exact stable HTTPS branch preview URL as an allowed redirect, with trailing slash for the root page. Use the stable preview alias shown by Cloudflare rather than the unique per-deployment URL. If no stable alias is available, use the current exact preview URL and update it after deployment. Confirm the alias serves the latest build.
5. After provider setup, enable `googleEnabled: true` in public/js/auth.config.js on the development branch. Do not merge yet.

## Verification

Run `node tests/google-oauth.test.js`. Test live on the preview in the same browser that starts the flow:
- Google sign-in, account chooser, callback, logout and re-login.
- Declined consent, blocked test account, unavailable provider; email login and guest tools still work.
- Existing email account / same verified Google email: confirm the correct workspace is used.
- Separate test accounts cannot select or update one another's workspace; check guest isolation and cross-device sync.
- Re-test email confirmation and password recovery after PKCE change. Open confirmation/recovery links in the initiating browser.
- Verify mobile browser and redirect handling. Review consent screen, production publishing requirements, privacy notice, account deletion and public email delivery before launch.

## References
- https://supabase.com/docs/guides/auth/social-sign-in/auth-google
- https://supabase.com/docs/guides/auth/redirect-urls
- https://developers.cloudflare.com/workers/previews/
- https://developers.google.com/identity/branding-guidelines
