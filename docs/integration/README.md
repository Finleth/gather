# Gather integration plan

Design agreed in discovery, December 2026. This describes the target system. The [local application](../../README.md#local-accounts) uses PostgreSQL and TanStack Query for password and Google signup, verification, approval, profile editing, credential linking, recovery, sessions and account access management. Google requires a configured OAuth client. The [standalone demo](../../README.md#standalone-demo) stores sample data in the browser. The hosted application uses the account API.

Start with [the first end-to-end milestone](rollout.md). Use the [API contract](api.md), [database design](database.md) and [scheduling rules](scheduling.md) together. Names, payloads and implementation details are proposed defaults. Explicit product decisions take priority.

The local application and standalone demo share [workspace navigation](../../apps/web/app/_workspace/WorkspaceShell.tsx). The Schedule navigation item shows its icon and label. Teams uses a three-person group icon in navigation, team cards and membership sections. People uses the two-person icon. The [signed-in workspace](../../apps/web/app/_workspace/MemberWorkspace.tsx) reads the account, church timezone, People directory, teams, recurring service definitions, segment preferences, unavailable dates and admin review queue from the API. The [schedule](../../apps/web/app/_scheduling/ServerSchedule.tsx) shows recurring and dated services. Admins can draft and publish assignments. Members see current published rosters. The bell shows active notifications for the signed-in account. Active members and admins use the same People directory and People preview on Overview. The directory displays person cards on smaller screens and a table on larger screens. Desktop tables balance the Person, Serving and Teams columns while leaving room for account status and availability. Cards and the table display real team badges with soft, filled tags tinted to each team’s configured color and green Serving badges from recurring segment opt-ins, with three badges shown initially. Members expand a row or card to see selected recurring segments grouped by service. In both views, each start time sits beside its segment name, with the team tag and recurrence below the name. Admins can expand badge overflow in the table. Admins receive additional directory fields and can open the `/people/{id}` profile page through a card or a pencil icon in the table. Member row chevrons and self-service settings icons appear at the right of the table and cards. Selecting your own row opens My account at `/account`. Legacy self and member profile links redirect to My account or the matching expanded directory row. The Teams view lists database-backed teams, joins and confirmed leaves. **View people** opens the People directory filtered by team. Admins create teams, edit team details and delete teams with no members, recurring segments or upcoming scheduled segments. They manage team memberships from People profiles. The Services view lets admins create, edit and remove recurring services and their segments. The profile page places Account details beside a column containing Teams and Segments, and stacks all three cards on smaller screens. My account has Personal details, Serving preferences and Sign-in & security sections. Members manage their own teams, segment preferences and unavailable dates there, and My preferences in People or Teams opens Serving preferences directly. Admins manage their own account here, including existing access controls. Admins edit all three cards in one profile draft, with role/status controls in Account details. Successful saves display a success notification, and Back returns to People. The standalone demo uses the same page layout and preference controls. Admin draft generation writes actual dated assignments. The standalone demo keeps its own identities, sample assignments and schedule editing tools.

See [UI styling and accessibility](ui-accessibility.md) for the shared design and interaction conventions.

The [installable web app](../../README.md#install-gather-on-your-phone) uses the same Next.js routes, authentication and API. Its [manifest](../../apps/web/app/manifest.ts) launches the workspace at `/` in standalone mode. The [installation controls](../../apps/web/app/_pwa/Install.tsx) appear on mobile Overview and under Personal details. The [service worker](../../apps/web/public/sw.js) handles failed navigations and displays test and schedule push notifications. It keeps private workspace data out of service worker caches.

## Feature map

Active members can add shared notes to dated services. Notes have read-only version history and can notify people on the published roster through the bell and on enabled push devices. [Service notes](scheduling.md#service-notes)

Next.js routes live in [apps/web/app](../../apps/web/app). The underscore folders contain components, hooks, local types and fixtures grouped by feature. [ServerWorkspace](../../apps/web/app/_workspace/ServerWorkspace.tsx) checks the session and renders the signed-in workspace or application status. The standalone demo uses [usePreviewData](../../apps/web/app/_workspace/usePreviewData.ts) for browser storage.

| Feature | Web folder | NestJS module or current data source |
|---|---|---|
| Sign-in, sessions and password recovery | `_accounts` | [AuthModule](../../apps/api/src/auth/auth.module.ts) |
| Signup, verification, invitations, Google linking and approvals | `_accounts`, `google/return`, `verify-email` | [AccountsModule](../../apps/api/src/accounts/accounts.module.ts) |
| Administrative profiles, roles and suspension | `_people/ServerPeopleDirectory.tsx`, `_people/ServerPersonProfile.tsx` | [UsersModule](../../apps/api/src/users/users.module.ts) |
| Profile and sign-in settings | `account` | [UsersModule](../../apps/api/src/users/users.module.ts) |
| Workspace timezone | `_settings` | [SettingsModule](../../apps/api/src/settings/settings.module.ts) |
| Notifications | `_notifications` | [NotificationsModule](../../apps/api/src/notifications/notifications.module.ts) serves the signed-in member’s inbox. Account and schedule changes stage notices in their own transactions. |
| Teams and directory | `_teams`, `_people` | [TeamsModule](../../apps/api/src/teams/teams.module.ts) and the role-aware People API in UsersModule. The standalone demo uses sample fixtures. |
| Segment preferences and unavailable dates | `_availability` | UsersModule persists segment opt-ins, frequencies and whole-day unavailability. |
| Service templates and segment editing | `_services` | [ServicesModule](../../apps/api/src/services/services.module.ts) persists admin-managed recurring definitions. The standalone demo uses its own fixtures. |
| Calendar, generation and team filtering | `_scheduling` | [SchedulesModule](../../apps/api/src/scheduling/schedules.module.ts) projects recurring dates, saves dated exceptions and versions assignments in draft and published rosters. |

The [root module](../../apps/api/src/app.module.ts) composes the HTTP features and health checks. Controllers validate requests and delegate to services. [DatabaseModule](../../apps/api/src/database/database.module.ts) supplies the shared Drizzle connection pool. Onboarding and password operations prepare delivery records inside their transactions. [MailModule](../../apps/api/src/mail/mail.module.ts) tracks delivery after commit using local SMTP in development and the Resend API in production. The mail layer receives typed email kinds and their dynamic data, renders a shared HTML and plain-text design, and supports optional [Resend-hosted templates](hosting.md#email-templates) by email kind.

The web app and API import contracts from [@gather/shared](../../packages/shared/index.ts). The package re-exports authentication, onboarding, user, team, service, schedule and notification contracts from `auth.ts`, `accounts.ts`, `users.ts`, `teams.ts`, `services.ts`, `participation.ts`, `schedules.ts` and `notifications.ts`. Common field validators live in `fields.ts`. Add new API schemas in the corresponding feature file and export them through the package entry point.

## Architecture

One deployment serves one church. Start with roughly four teams and three to four weekly services of three to ten segments each. Keep generation synchronous for up to 12 months and benchmark it before launch. No tenant IDs, third-party API program, native client, Google Calendar sync, SMS delivery, audit UI or persistent worker in the first release.

```text
Browser on one HTTPS origin
  /          -> edge router -> Next.js pages and assets
  /api/*     -> edge router -> NestJS -> Drizzle -> PostgreSQL
                                 |----> Google identity
                                 |----> Profile photos (private Vercel Blob hosted, local disk in development)
                                 '----> transactional email adapter
```

The browser uses TanStack Query and fetch against relative /api URLs. The edge routes API requests directly to NestJS. Next.js serves the UI without API handlers. The first-party API is internet-reachable. NestJS must authenticate, authorize and validate every operation, with explicit exceptions for onboarding, login and recovery. Keep detailed readiness checks internal. Use the same paths locally through a development proxy. Keep existing direct local health checks working.

- Use shared Zod schemas and inferred types at the API boundary. Keep Drizzle rows internal to the API. The draft scheduling engine runs in the API.
- Cache server data by signed-in identity, resource and range. Keep form drafts, filters and selections in React. Clear caches on logout or account change. Disable shared caching of private responses.
- Optimistically join a team, change simple preferences and mark notifications read. Roll back failures, then refetch affected queries. Wait for server confirmation for destructive or cross-record changes, claims, generation and publishing. Preserve edits on a stale revision and offer reload.
- Use server time and an admin Settings page with an IANA timezone, initially America/Los_Angeles. Clients display church-local dates regardless of device timezone.

## Identity and access

One voluntary signup creates one schedulable account. No household profiles, guest volunteers or team leaders. Multiple relatives may share an inbox. Only members who use password sign-in need a private username, unique regardless of case. First and last names and email are required. Phone is optional.

1. A setup CLI creates the initial active admin. A shared registration link can be rotated by an admin, invalidating old links. Recheck the link when completing signup.
2. Register by username and password or Google. Selecting a valid Google account submits signup immediately using its name and email. Collect missing required fields only if the profile is incomplete. Google-only accounts have no username. Verify the selected email before entering the approval queue. A Google-verified Gmail or Workspace address can satisfy verification. Other Google account addresses require Gather email verification. Identify Google users by [verified subject](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token), never by email. Link Google after confirming the current Gather password. Set up password sign-in after a fresh Google authorization for the linked subject, tied to the existing Gather session. A Google member may add a username and password together later and retain Google sign-in.
3. Verified applicants see only a waiting screen until an admin approves. Keep declines for reconsideration. Approval grants immediate access, even with zero teams. Suspension blocks access and revokes sessions.
4. For a signed-in password change, verify the current password before accepting the new one and keep the current session signed in while revoking other sessions on success. For forgotten passwords, accept a username and send a single-use, expiring link to the account's verified address. Anyone controlling a shared mailbox can recover its password accounts. Use a generic response, rate limits and [OWASP recovery guidance](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html). Use [Argon2id](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) for passwords.
5. Proposed session design uses a 15-minute access JWT and a rotating refresh credential with a fixed lifetime of 30 days from login. Use Secure, HttpOnly, SameSite cookies, CSRF protection and origin checks on mutations. Validate signature, issuer, audience, expiry and current session, account and role on the server. Never persist credentials in browser storage. See [OWASP session guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).

Members may read names, roles, team memberships, recurring segment opt-in badges and the whole published schedule. Keep contact details, usernames, availability and serving frequencies out of member-facing directory and schedule responses. Members can manage their own participation. Admins have the same personal capabilities plus approvals, settings, teams, scheduling, role management and editing others' profiles and participation. The shared People directory reads one endpoint using the current account's existing admin flag. Members see active accounts' names, roles, status, team memberships and recurring segment badges and serving details. Admins additionally see the active admin count, suspended accounts, email addresses, unavailable-date counts and revisions for access management. An admin can open an approved account's profile to edit team memberships, segment preferences and unavailable dates. The Account details card shows the person’s contact and account access controls. All three cards share one admin draft that saves atomically. The verified email is read-only. Profile, membership, preference and unavailable-date changes share the account revision and record the admin and affected user in the audit log. Access changes protect the active admin count transactionally and audit the actor and affected account. Suspension revokes all sessions and unused recovery links. Reactivation requires a fresh sign-in.

## Notifications and delivery

The signed-in bell shows active system notices. Assignment reconciliation, withdrawals and vacancies are planned with their respective workflows.

[Web Push](hosting.md#web-push) lets active members opt in, test delivery and remove devices. Publishing a roster also sends each affected member one alert per registered device. Republishing includes members whose assignments were removed. A range publication consolidates alerts and opens the earliest affected current service when tapped. Push uses the bell's rendered title and body at send time, including service names and times or a range summary. This information may appear on the lock screen. A member who needs to sign in can continue to the service afterward.

**My account → Notifications → Push alert preferences** controls new schedules, assignment changes, cancellations, rescheduling, restorations, service note updates and assignment reminders across all enabled devices. The event alerts start enabled. A mixed publication includes only allowed events in the push summary and opens the earliest allowed service. The bell shows the complete publication.

| Event | Recipient | Delivery |
|---|---|---|
| Verification, reset, decline | Account holder | Email |
| Approval | Account holder | Email and in-app |
| Verified request pending review | Admins | Email and in-app |
| Team departure or removal affecting scheduled assignments | Admins | In-app (with scheduling integration) |
| Sabbatical, withdrawal, new staffing gap or filled vacancy | Admins | In-app |
| Publication and published assignment changes | Affected members | In-app and push on enabled devices |
| Service move, cancellation or restoration | Published roster members | In-app and push on enabled devices |
| Service notes updated with notifications enabled | Published assignees other than the editor | In-app and push on enabled devices |
| Open vacancy | Eligible members | In-app |
| Assignment reminders | Published assignees who enable reminders | Push on enabled devices |

Ordinary team membership changes and draft edits do not send alerts. Each publish action produces one bell item per affected recipient. A first publication includes only services where that person is assigned. Republishing alerts only people whose assignments changed, including anyone removed. Separate publish actions stay separate. The count of services in that item decreases as individual services end or newer notices replace them. Selecting it opens the first remaining service day. A move follows the new end time, a cancellation remains until the service would have ended, and a restoration replaces the cancellation. The [scheduling rules](scheduling.md) define the end time.

System inbox titles and bodies come from [database templates](database.md#delivery-and-history). Template edits take effect on the next inbox fetch, including for notices that are already visible. An admin editor is planned.

The bell shows newest first and counts unread items. Selecting one marks it read. **Mark all as read** keeps items visible. Dismissal hides an item for that recipient only. Expiration removes items from both the list and badge without deleting database rows. There is no history screen. Pending requests appear only to current admins until a decision and link to Approvals. Approval notices link to Overview and last seven days. A focused, visible tab polls every minute until five minutes of inactivity. Opening the bell, returning to the workspace or resuming activity refreshes the inbox. The browser also uses server time to remove expired items between requests.

[Delivery planning](../../apps/api/src/notifications/delivery-plan.ts) shares the recipient, source ID and deduplication key across channels. Each change stages its intended deliveries inside the business transaction. Account approval and pending review use email and the inbox. Verification, password reset and decline use email only. Roster publication and dated service changes use the inbox rows for push delivery after commit. Email delivery status and retries are independent of reading, dismissing or expiring an item. Secret URLs stay out of the inbox and database delivery records.

A producer can stage a timed plain-text message with a source ID, a recipient-specific key, a title, body, optional visibility time and required expiry. A future admin composer can resolve its audience to individual recipients and use this same path. There is no public send endpoint or composer. For future SMS and push delivery, add a separate delivery record per channel and destination, format channel-specific content and use the existing after-commit pattern. Recheck consent, current eligibility, destination and expiry before sending or retrying. A phone number alone does not indicate consent. Bell dismissal cannot recall an external message.

**Assignment reminders** starts off in **Push alert preferences**. Turning it on expands **Reminder times** beneath the switch and adds a one-hour reminder before the member's first published assignment in each service if no times are saved. Members can add, edit or remove reminders from 5 minutes to 3 days before the assignment. The editor accepts five-minute increments, whole hours or whole days. Turning reminders off pauses delivery and keeps any saved times. The scheduler checks current preferences, assignments, service times and device sessions at each run. Tapping a reminder opens the affected service. [Scheduler setup](hosting.md#serving-reminder-scheduler)

Persist transactional email intent with the business change. Attempt delivery after commit within the request, with deduplication and a bounded retry. Record failures for an operator retry command and allow verification resend. A delivery outage must leave the account recoverable without replaying the mutation. Without a worker, retries outside requests require operator action.

## Deployment and cost checks

The [hosted application](https://gather.warnerchurch.com/login) runs on Vercel in the `finleth/gather` project. The project deploys both services from `main` in `Finleth/gather`. The demo uses browser-local sample data when run locally. See the [deployment runbook](hosting.md). Review quotas, data-handling settings and eligibility before broader rollout.

| Environment | Deployment and isolation |
|---|---|
| Local | Existing Docker Compose stack plus routing and Mailpit for captured mail. Use synthetic fixtures. |
| Preview | Vercel preview with isolated non-production database and credentials. Disable real mail, restrict OAuth redirects and never copy production member data. |
| Hosted production | Vercel Services routes requests to Next.js and NestJS. Neon hosts PostgreSQL. Resend delivers account emails. GitHub Actions applies pending migrations on main and the [required Vercel check](hosting.md#automatic-production-migrations) gates promotion. |
| Self-hosted production | Support Docker Compose with production builds, HTTPS reverse proxy, private API and DB ports, external secrets, persistent volume, migration job, health checks, backups and restore tests. The existing development Compose file uses watch mode and needs a separate production configuration. |

- [Vercel Hobby terms](https://vercel.com/legal/terms) limit use to personal or non-commercial projects. Confirm eligibility and review the model training opt-out before using real data. Monitor [invocations and requests](https://vercel.com/docs/plans/hobby). [Daemon quotas](https://vercel.com/docs/daemons/limits) rule out an always-running worker for a full free month.
- [Neon Free](https://neon.com/pricing) currently allows 100 CU-hours per project monthly. At 0.25 CU this covers about 400 hours. A continuously awake 30-day database would use 180 CU-hours. Avoid constant DB readiness probes in hosted environments. Watch compute, storage and transfer.
- [Resend Free](https://resend.com/pricing) currently allows 100 emails per day and 3,000 per month. Count admin fan-out during signup drives. Preserve the [domain verification records](https://resend.com/docs/dashboard/domains/introduction) for the sender.
