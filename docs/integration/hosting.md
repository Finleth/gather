# Hosted accounts

[Gather](https://gather.warnerchurch.com/login) runs on the [Gather Vercel project](https://vercel.com/finleth/gather). The Git-connected project deploys both services from the repository root on Node 24. Pushes to main trigger production deployments. Keep both integrations scoped to production on `gather`.

## Configuration

[Vercel Services](../../vercel.json) passes the original `/api/*` path to NestJS. Next.js handles all other paths. The API's direct database health check stays off public routes. Use the canonical origin for sign-in, invitations and email links.

The two older Vercel URLs, `gather-two-cyan.vercel.app` and `gather-accounts.vercel.app`, redirect to `gather.warnerchurch.com`.

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_ACCOUNT_MODE=server` | Select real accounts at web build time. |
| `WEB_ORIGIN=https://gather.warnerchurch.com` | Exact allowed origin and email link base, without a trailing slash. |
| `AUTH_SECRET` | Random production signing secret of at least 32 characters, shared across instances. |
| `DATABASE_URL` | Neon pooled connection for the API, up to four connections per instance. |
| `DATABASE_URL_UNPOOLED` | Direct connection preferred by Drizzle Kit for migrations. |
| `RESEND_API_KEY` and `MAIL_FROM` | Production mail via Resend from `accounts@gather.warnerchurch.com`. |
| `RESEND_TEMPLATE_VERIFY`, `RESEND_TEMPLATE_RESET`, `RESEND_TEMPLATE_PENDING`, `RESEND_TEMPLATE_ACTIVE`, `RESEND_TEMPLATE_DECLINED` | Optional published Resend template IDs or aliases for individual account email types. |

The API runs in Portland near Neon in Oregon. Keep credentials server-side. Development uses Mailpit. Use a disposable database and a mail sandbox for any future preview environment.

## Email templates

All five account emails use the [shared Gather HTML layout](../../apps/api/src/mail/templates/layout.ts) and [message definitions](../../apps/api/src/mail/templates/account-email.ts). The layout uses Gather's sage and forest green palette, a wordmark, action buttons and copyable links. It renders a plain-text alternative alongside the HTML. Production sends both through the Resend API by default. Development captures both in Mailpit, even when hosted template settings are present.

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

## Release

1. Follow the [release checks](rollout.md#checks-for-every-implementation-increment). Run tests only against disposable local data. Check the production build with `NEXT_PUBLIC_ACCOUNT_MODE=server npm run build`.
2. Use a clean copy of the reviewed sources. Run `vercel link --scope finleth --project gather` and confirm the project and root with `vercel project inspect --scope finleth`. Keep generated credentials outside source control and deployment uploads.
3. Check the restore point and review any pending SQL. For compatible schema changes, supply the production direct connection securely to `npm run db:migrate` as a separate step before promotion. Never run migrations on every request. The initial admin already exists. Use password recovery for that account.
4. Run `vercel deploy --prod --skip-domain --scope finleth`. Check the staged deployment with authenticated tooling. Expect 200 for `/login` and 401 with private caching disabled for anonymous `/api/me`. Revoke any temporary automation bypass created for testing.
5. Check that `/join`, `/verify-email`, `/forgot-password` and `/reset-password` all return 200 in server mode. Verify that opening the verification page alone leaves the token unused. Run `vercel promote <deployment-url> --scope finleth` for the tested build. Verify the canonical URL, secure session cookies, admin access and logout. If necessary, restore the previous compatible deployment and handle schema recovery separately.

## Operations

Each account email is attempted after commit. The Resend request uses the delivery row ID as its idempotency key for one retry. A sent row means provider acceptance. Check Resend for delivery or bounces. Use verification resend or a new password reset for expired links. Never log message bodies or tokens.

Monitor database compute and email quotas. Avoid periodic database probes that prevent Neon from sleeping. Before inviting a larger group, review shared rate limits, backup restoration, hosting eligibility and privacy settings. The current request guard counts mutations per process.
