# Hosted accounts

[Gather](https://gather.warnerchurch.com/login) runs on the [Gather Vercel project](https://vercel.com/finleth/gather). The Git-connected project deploys both services from the repository root on Node 24. Pushes to main trigger production builds and the migration workflow. The [required migration check](#automatic-production-migrations) gates production promotion. Keep both integrations scoped to production on `gather`.

## Configuration

[Vercel Services](../../vercel.json) passes the original `/api/*` path to NestJS. Next.js handles all other paths. The API's direct database health check stays off public routes. Use the canonical origin for sign-in, invitations and email links.

Both services share the [Gather project environment variables](https://vercel.com/finleth/gather/settings/environment-variables). Scope production credentials to Production. Next.js exposes the `NEXT_PUBLIC_` values used by its client code at build time. The API reads private credentials on the server. See [Vercel Services](https://vercel.com/docs/services) and [Next.js environment variables](https://nextjs.org/docs/app/guides/environment-variables).

The two older Vercel URLs, `gather-two-cyan.vercel.app` and `gather-accounts.vercel.app`, redirect to `gather.warnerchurch.com`.

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_ACCOUNT_MODE=server` | Select real accounts at web build time. |
| `NEXT_PUBLIC_GOOGLE_ENABLED=true` | Enable Google account actions in the web build. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google OAuth web client credentials read by NestJS on the server. |
| `WEB_ORIGIN=https://gather.warnerchurch.com` | Exact allowed origin and email link base, without a trailing slash. |
| `AUTH_SECRET` | Random production signing secret of at least 32 characters, shared across instances. |
| `DATABASE_URL` | Neon pooled connection for the API, up to four connections per instance. |
| `DATABASE_URL_UNPOOLED` | Direct connection preferred by Drizzle Kit for migrations. |
| `BLOB_STORE_ID` | Private profile photo store ID added by the Vercel Storage connection, scoped to Production. The SDK uses Vercel OIDC. |
| `BLOB_READ_WRITE_TOKEN` | Server-only private profile photo credential when the connection uses a token. The production CLI connection sets this variable. |
| `RESEND_API_KEY` and `MAIL_FROM` | Production mail via Resend from `accounts@gather.warnerchurch.com`. |
| `RESEND_TEMPLATE_VERIFY`, `RESEND_TEMPLATE_RESET`, `RESEND_TEMPLATE_PENDING`, `RESEND_TEMPLATE_ACTIVE`, `RESEND_TEMPLATE_DECLINED` | Optional published Resend template IDs or aliases for individual account email types. |

The API runs in Portland near Neon in Oregon. Keep credentials server-side. Development uses Mailpit. Use a disposable database and a mail sandbox for any future preview environment.

## Profile photo storage

Connect a **private** Vercel Blob store to `finleth/gather` for **Production** only. The Gather store is `gather-profile-photos` in Portland (`pdx1`). In a replacement project, create and connect the store from its **Storage** tab, or run `vercel blob create-store gather-profile-photos --access private --region pdx1 --environment production --yes` from the linked project. The API supports either the store ID with Vercel OIDC or the read-write token added by the current connection. Production deployment uses the normal [migration gate](#automatic-production-migrations). See [Vercel private storage](https://vercel.com/docs/vercel-blob/private-storage).

Local development stores photos on disk and works offline. Compose uses the `profile_photos` volume, which persists through container recreation. With `npm run dev` or `npm run dev:api`, the API writes to `apps/api/.gather/profile-photos` by default. Set `PROFILE_PHOTO_DIRECTORY` to use another local directory. Local photos use the same authenticated API routes as hosted photos.

The browser accepts JPEG, PNG and WebP originals up to 20 MiB and sends only the confirmed 256 × 256 crop to the API. The API stores one 256 × 256 WebP thumbnail per member. Private photo delivery uses an authenticated API request and revalidates browser caches. Watch hosted Blob storage, transfer and operation quotas in Vercel. If a storage delete fails after the profile changes, the old image immediately loses its Gather URL and the API logs its storage key for cleanup. Before deleting a logged photo manually, confirm its version is no longer current. See [Blob pricing and limits](https://vercel.com/docs/vercel-blob/usage-and-pricing).

After release, use an active admin and an active member to check upload, replacement and removal in My account and verify the result in the People directory and on the admin edit user page. Confirm that the admin sees the photo beside the member’s name and that photo controls are available only in My account. In a signed-out browser, verify that opening the image’s Gather URL directly returns 401.

## Google sign-in

Use a Google OAuth 2.0 **Web application** client in [Google Auth Platform](https://console.cloud.google.com/auth/overview). Configure the Branding, Audience and Data Access sections for Gather, including the support email and applicable app policies. Choose **External** if volunteers use personal Google accounts, and add the intended testers while the app is in testing. Request the `openid`, `email` and `profile` scopes.

Create separate clients for production and local development under **Clients**. Set these exact authorized redirect URIs, each on its respective client.

| Environment | Authorized redirect URI |
|---|---|
| Production | `https://gather.warnerchurch.com/api/auth/google/callback` |
| Local | `http://localhost:3000/api/auth/google/callback` |

If the local web port changes, update the callback to match `WEB_ORIGIN`. Google requires an exact URI match. The authorization code exchange runs on NestJS, so no authorized JavaScript origins are required for this flow. See [Google's OpenID Connect server flow](https://developers.google.com/identity/openid-connect/openid-connect).

In the [Gather project environment variables](https://vercel.com/finleth/gather/settings/environment-variables), add `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `NEXT_PUBLIC_GOOGLE_ENABLED=true`, all scoped to Production. Choose Secret for `GOOGLE_CLIENT_SECRET` and Config for `GOOGLE_CLIENT_ID` and `NEXT_PUBLIC_GOOGLE_ENABLED`. Redeploy the Gather project so both services receive the updated settings. `WEB_ORIGIN` must be the canonical HTTPS web origin and `AUTH_SECRET` must be stable across instances to validate the short-lived Google cookies. Leave Google disabled in previews until a separate client and exact preview origin are configured.

For local Compose, run `cp -n .env.example .env` at the repository root to create the ignored configuration from the [example](../../.env.example) if it does not already exist. Edit `.env` with `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `NEXT_PUBLIC_GOOGLE_ENABLED=true`, then run `docker compose up -d --build --wait`. For direct development, export the variables before starting the API and web app. The web flag is optional and defaults to disabled. The API rejects OAuth start requests if its credentials are absent.

Test with an invited Google account, an unrelated email-sharing account, an existing username/password account and separate browser profiles. Check Google callback success, cancellation, approval, explicit linking, password setup and sign-out. Confirm that a Google-only member can still sign in before changing OAuth client configuration. Google access and refresh tokens are discarded after the identity has been verified. Gather issues its own session cookies. A third-party email address may require Gather's own email confirmation, as described in [Google's identity verification guidance](https://developers.google.com/identity/sign-in/web/backend-auth).

## Email templates

Account emails use the [shared Gather HTML layout](../../apps/api/src/mail/templates/layout.ts) and [message definitions](../../apps/api/src/mail/templates/account-email.ts). The layout uses Gather's sage and forest green palette, a wordmark, action buttons and copyable links. It renders a plain-text alternative alongside the HTML. Production sends both through the Resend API by default. Development captures both in Mailpit, even when hosted template settings are present.

Keep the email header text-only with the original **gather.** wordmark. Mailbox providers manage the [sender picture](#sender-picture) separately.

When ready to manage an individual design in Resend, [create or import a template](https://resend.com/docs/dashboard/templates/introduction) with its own subject and the following variable contract.

| Email | Server environment variable | Template variables |
|---|---|---|
| Email verification | `RESEND_TEMPLATE_VERIFY` | `ACTION_URL` containing the complete verification URL with the token fragment |
| Password reset | `RESEND_TEMPLATE_RESET` | `ACTION_URL` containing the complete reset URL with the token fragment |
| Admin review request | `RESEND_TEMPLATE_PENDING` | `ACTION_URL` pointing to the account approvals page |
| Account approved | `RESEND_TEMPLATE_ACTIVE` | `ACTION_URL` pointing to the Gather workspace |
| Account declined | `RESEND_TEMPLATE_DECLINED` | None |

For linked templates, add the string variable `ACTION_URL` and use `{{{ACTION_URL}}}` in the button href and fallback link. Use the exact URL supplied by the API. Include the 24-hour verification or 30-minute reset expiry and appropriate instructions in the template copy. Keep click tracking disabled for the account sending domain so these links go directly to Gather.

To export the verification HTML as a starting point, run from `apps/api` with dependencies installed:

```sh
npx ts-node -e 'import { renderAccountEmail } from "./src/mail/templates/account-email"; console.log(renderAccountEmail({ kind: "verify", actionUrl: "{{{ACTION_URL}}}" }).html)' > /tmp/gather-verify.html
```

Create the template with the exported HTML or Resend's editor, define its subject and variables, test with synthetic URLs, and publish it. Set the corresponding environment variable in Vercel and deploy. The API will then send the configured template ID or alias and variables to Resend, which renders the message using the published version. The sender remains controlled by `MAIL_FROM`. With no configured template ID, the API uses the code-defined design. Remove the ID and redeploy to revert an email to its built-in template. Subsequent design edits can be published in Resend without redeploying Gather. See the [send email API](https://resend.com/docs/api-reference/emails/send-email) and [template variables](https://resend.com/docs/dashboard/templates/template-variables) for the provider contract.

Templates managed in Resend are exercised with test sends in Resend. The local code templates remain available in Mailpit. Preserve the link's complete fragment and check that opening a verification link still requires confirmation. The delivery ledger and idempotency key remain the same in both production modes.

## Sender picture

The [sender logo](../../apps/web/public/bimi.svg) uses the same lowercase **g.** as the PWA. Deploying the asset alone does not enable a sender picture. Each receiving provider controls display. Follow the [BIMI implementation guide](https://bimigroup.org/implementation-guide/) with the church's mail administrator.

1. Verify that `https://gather.warnerchurch.com/bimi.svg` serves the SVG without authentication as `image/svg+xml`. Validate the SVG Tiny PS file before requesting a certificate.
2. Check SPF, DKIM and DMARC alignment for Resend and every other legitimate church sender before changing mail policy. BIMI requires DMARC enforcement across the organizational domain and subdomains with quarantine or reject at 100 percent. Changing this policy prematurely can interrupt unrelated church mail.
3. For [Gmail](https://workspaceupdates.googleblog.com/2024/09/gmail-additional-bimi-protections.html), obtain a Common Mark Certificate or Verified Mark Certificate covering this logo and domain. Host the certificate chain over HTTPS.
4. For `accounts@gather.warnerchurch.com`, publish a TXT record at `default._bimi.gather.warnerchurch.com` with `v=BIMI1; l=https://gather.warnerchurch.com/bimi.svg; a=<certificate HTTPS URL>`. Replace the placeholder with the actual URL. Only some providers accept a record without a certificate. Validate the record and check a delivered message with a supported provider.

## Home screen installation

Serve the app over HTTPS on the canonical Gather origin. Next.js serves `/manifest.webmanifest`, `/sw.js`, the favicon and the PNG icons without authentication. Keep the service worker at the root and allow revalidation on release. Development builds skip registration. Use a production build on localhost or HTTPS to verify it.

Before release, follow the [installation steps](../../README.md#install-gather-on-your-phone) on Android Chrome and iOS Safari. Check the home screen icon, standalone launch, login and session renewal, Google return, email links, schedule PDFs and profile photos. After the worker activates, reload online, then reload without a network connection. Check the offline page, reconnect and select **Try again**. Confirm API requests never return this page and that a subsequent deployment loads normally.

## Web Push

Deploy migrations `0015_push_subscriptions` and `0016_push_alert_opt_outs` through the regular migration workflow. For each environment, generate a separate VAPID key pair with the installed `web-push generate-vapid-keys` CLI. Set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` for the API. Use a contact such as `mailto:accounts@gather.warnerchurch.com` for the subject. Keep the private key in the server environment and out of source control. The signed-in device API exposes the public key. Keep the key pair stable because the browser binds subscriptions to it.

Use localhost for development or HTTPS on a phone. Keep browser push services reachable from the API. For an iPhone or iPad on 16.4 or later, install and launch Gather from the Home Screen. In Chrome for Android, use the installed app or the browser tab. Open **My account → Notifications**, tap **Enable notifications** and accept the prompt, then tap **Send test notification**. Check the device receives the alert and tapping it opens or focuses Gather. Also test denial, removal, account switching, and a locked phone with Gather closed. Server acceptance records only the handoff to the push provider.

For publication push, open an existing installation online after deployment so it can update the service worker. In a test workspace, publish a range to one opted-in member and verify one alert per device with the earliest affected service as its destination. Remove an assignment, republish and verify that the removed member receives an alert. Check an unchanged member receives none. Test tapping with Gather already open and again after the session expires.

Keep the recipient signed in on a separate browser profile or device while testing as an admin. Tabs in the same Safari profile share the sign-in, and signing the recipient out makes that session's push subscription ineligible. For local Docker development, the web service mounts `apps/web/public` so the browser can fetch the current worker. After changing the Compose mounts, run `docker compose up -d --wait web` once to recreate the web container. Reopen the recipient's app online before publishing another assignment.

Move a published service to another date, then cancel and restore it. At each step, compare the title and body with the bell, and tap the alert to verify the date and service status. Affected members with several assignments in the service receive one alert per eligible device.

Update the notes for an upcoming published service with **Notify assigned people** checked. Compare the push with the bell and tap it to verify that it opens the service and its current notes. Save another change with the option unchecked and verify that the save is silent.

In **My account → Notifications → Push alert preferences**, turn off one type and verify that the corresponding event appears in the bell without sending push to that member's devices. Verify that a second enabled type continues to reach those devices. In a mixed publication, confirm that the push opens the earliest service that still qualifies.

Automatic push attempts run after the schedule transaction commits. Compare the title and body with the bell when testing single and range publications. The API shortens unusually long copy if the serialized UTF-8 payload would exceed 3,900 bytes. The API limits concurrency and the time spent on delivery. Expired or superseded notices are excluded, and delivery failures are logged without subscription credentials. The signed-in inbox retains notices when a push fails. This release has no automatic retry queue.

### Serving reminder scheduler

Apply migrations `0017_serving_reminders` and `0018_customizable_serving_reminders` through the regular migration workflow. Local Docker Compose checks for due reminders once a minute. Set `SERVING_REMINDERS_LOCAL=false` to pause the timer. When running the API directly, set `SERVING_REMINDERS_LOCAL=true` to enable it. The development timer requires Web Push credentials.

Generate a dedicated secret with `openssl rand -hex 32`. Save it as `CRON_SECRET` of type **Secret** in [Gather’s Vercel environment variables](https://vercel.com/finleth/gather/settings/environment-variables), scoped to **Production**. Deploy the reminder code with the new environment variable. Wait for the migration check and production promotion. [Vercel environment variables](https://vercel.com/docs/environment-variables/managing-environment-variables)

Use a one-minute schedule (`* * * * *`) for production. Reminders can be due five minutes before an assignment. A five-minute polling interval leaves little room for a delayed run.

- **Hobby.** Use an external scheduler such as cron-job.org. Send `GET` to `https://gather.warnerchurch.com/api/internal/serving-reminders` with the `Authorization` header set to `Bearer <CRON_SECRET>`. Vercel Schedules on Hobby has a 15-minute minimum interval and a 15-minute jitter window. Legacy Cron Jobs on Hobby run at most once daily. [Vercel Schedules limits](https://vercel.com/docs/schedules/limits) · [External scheduler settings](https://cron-job.org/en/faq/)
- **Pro or Enterprise.** Add a top-level `schedules` entry named `serving-reminders` in the root `vercel.json`. Set `schedule` to `* * * * *`, `path` to `/api/internal/serving-reminders`, and `requestMethod` to `GET`. Vercel supplies the bearer header from `CRON_SECRET`. After deployment, open **Observability → Schedules** to see run history or run it on demand. [Vercel Schedules configuration](https://vercel.com/docs/schedules/configuration) · [Authorization and verification](https://vercel.com/docs/schedules/migrate-from-cron-jobs#what-stays-the-same)

Run the scheduler once to confirm that it returns HTTP 200. `{"attempted":0,"accepted":0}` is normal if no reminders are due. The API returns 503 when `CRON_SECRET` is missing and 401 when the header is missing or incorrect.

To test on a phone, verify **Send test notification** in **My account → Notifications**. Under **Push alert preferences**, turn on **Assignment reminders** and use **Reminder times** to change the default one-hour reminder to **5 minutes**. Publish a test assignment for that member whose first segment starts about 10 minutes from now. Keep the member signed in on the phone. The reminder becomes due about five minutes later. After the next scheduled run, tap the reminder and check that it opens the test service.

The scan picks up reminders up to 20 minutes late and skips reminders whose first assignment starts before processing. It considers a roster or preference only if it was in effect by the reminder's due time. The API records one attempt per device and reminder. A failed provider handoff is counted in `attempted` and excluded from `accepted`. Failed attempts are not automatically retried. The endpoint processes at most 128 devices' reminders per run. Watch the scheduler response and database usage after enabling it.

## Release

### Automatic production migrations

The [Production migrations workflow](../../.github/workflows/migrate.yml) runs on every push to `main` in GitHub Actions. It installs the locked dependencies, tests the deployment configuration and runs `npm run db:migrate` with the direct Neon connection. Drizzle records applied migrations and only applies pending SQL. The workflow permits one active production migration run at a time and does not cancel an active run when a new commit arrives.

The `finleth/gather` project requires the GitHub migration check for production. To recreate the setup for a replacement project, complete these steps before releasing schema changes.

1. In the [Gather GitHub repository](https://github.com/Finleth/gather/settings/environments), create the `production` environment and restrict its deployment branches to `main`. Add an environment secret named `DATABASE_URL_UNPOOLED` with the direct production Neon connection string. The workflow fails if this secret is empty, including if a pooled or local database URL is available.
2. Merge the workflow as a setup change and verify that the **Migrate production database** job in **Production migrations** succeeds in GitHub Actions.
3. In Vercel, open Gather's **Settings → Build and Deployment → Deployment Checks**, choose GitHub, and require the **Migrate production database** check. Keep automatic assignment of production domains enabled. Vercel holds a production build until the check for that commit passes. See [Vercel Deployment Checks](https://vercel.com/docs/deployment-checks#github-checks).
4. On the next production deployment, verify that the check is present and the build is promoted only after it succeeds.

For each release, follow the [release checks](rollout.md#checks-for-every-implementation-increment), review the committed migration SQL and verify the database restore point before merging. Vercel can build while GitHub Actions migrates the database, so schema changes must remain compatible with the currently deployed application. A failed migration blocks promotion when the required check is configured. Correct the error and rerun the failed job for the current main commit or merge a reviewed fix. Never force-promote around a failed migration check. Preview deployments do not run the production workflow.

Run `npm run test:deployment` locally to verify the workflow and exercise the migration command with a simulated npm process. It does not connect to Neon.

### Manual releases

Use the following procedure for an exceptional manual release. Confirm that no automated migration is in progress before running a production migration manually. Verify that the migration check for the released commit has passed before promotion.

1. Follow the [release checks](rollout.md#checks-for-every-implementation-increment). Run tests only against disposable local data. Check the production build with `NEXT_PUBLIC_ACCOUNT_MODE=server npm run build`.
2. Use a clean copy of the reviewed sources. Run `vercel link --scope finleth --project gather` and confirm the project and root with `vercel project inspect --scope finleth`. Keep generated credentials outside source control and deployment uploads.
3. Check the restore point and review any pending SQL. For compatible schema changes, supply the production direct connection securely to `npm run db:migrate` as a separate step before promotion. Never run migrations on every request. The initial admin already exists. Use password recovery for that account.
4. Run `vercel deploy --prod --skip-domain --scope finleth`. Check the staged deployment with authenticated tooling. Expect 200 for `/login` and 401 with private caching disabled for anonymous `/api/me`. Revoke any temporary automation bypass created for testing.
5. If Google is configured, test the [Google sign-in flow](#google-sign-in) on its authorized origin. Check that `/join`, `/verify-email`, `/forgot-password` and `/reset-password` all return 200 in server mode. Verify that opening the verification page alone leaves the token unused. Run `vercel promote <deployment-url> --scope finleth` for the tested build. Verify the canonical URL, secure session cookies, admin access and logout. Verify that members can read active names in People and that only admins receive suspended accounts, email addresses, individual profile details and access-management actions. Confirm that an admin can update a synthetic profile and that its new details appear to the account holder. Confirm that a synthetic suspended account cannot use either login method or refresh an old session. If necessary, restore the previous compatible deployment and handle schema recovery separately.

## Operations

Each account email is attempted after commit. The Resend request uses the delivery row ID as its idempotency key for one retry. A sent row means provider acceptance. Check Resend for delivery or bounces. Use verification resend or a new password reset for expired links. Never log message bodies or tokens.

Monitor database compute and email quotas. Avoid periodic database probes that prevent Neon from sleeping. Before inviting a larger group, review shared rate limits, backup restoration, hosting eligibility and privacy settings. The current request guard counts mutations per process.
