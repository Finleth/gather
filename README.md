# Gather

Gather is a team scheduling app with a Next.js frontend and a NestJS API using Drizzle and PostgreSQL.

See the [feature map](docs/integration/README.md#feature-map) for the frontend folders, NestJS modules and shared validation schemas.

**Hosted accounts** — [Sign in to Gather](https://gather.warnerchurch.com/login) with your username and password or Google when configured. New members need an invitation, email verification and admin approval. Account and approval data persist in Neon. The workspace supports database-backed teams, memberships, recurring services, segment preferences and admin draft schedules. The calendar shows recurring services before staffing. Members see published assignments. See the [deployment runbook](docs/integration/hosting.md) for releases and email delivery.

In **My account → Personal details**, members can upload, replace or remove their profile photo. After choosing an image, position it in the square and adjust the zoom before uploading. Signed-in members see photos in People and in the service rows beside the calendar, with initials as the fallback. Admins also see a read-only photo beside the member’s name on the edit user page. The [hosting runbook](docs/integration/hosting.md#profile-photo-storage) covers private storage setup.

**Already created an admin?** Run `docker compose up -d --build --wait`, then open [Gather sign-in](http://localhost:3000/login) with your username and password. See [local accounts](#local-accounts) for invitations, approval and recovery.

## Install Gather on your phone

Open [Gather](https://gather.warnerchurch.com/) in your phone's browser. The **Install Gather** card on Overview offers instructions. If you chose **Maybe later**, find the card under **My account → Personal details**.

- **Android** — Tap **Install app** when available, or open Chrome's three-dot menu and choose **Add to Home screen → Install**.
- **iPhone or iPad** — In Safari, tap **Share → Add to Home Screen**. Turn on **Open as Web App** if shown and tap **Add**.

Open Gather from its new home screen icon. Sign in again if prompted. The app needs an internet connection to load your schedule.

When Web Push is configured, open **My account → Notifications** and choose **Enable notifications**. Allow notifications at the system prompt, then select **Send test notification**. On iPhone and iPad, open Gather from the Home Screen on iOS or iPadOS 16.4 or later. Android Chrome also supports enabling from a browser tab. Gather sends alerts for newly published schedules and changes to your published assignments, including removals. You also receive an alert when a service you were assigned to is moved, canceled, or restored, or when someone updates its notes with **Notify assigned people** selected. Tap an alert to open the affected service.

Choose which alerts reach your devices under **My account → Notifications → Push alert preferences**. Each choice applies to every device where you’ve enabled push.

In **Push alert preferences**, turn on **Assignment reminders** to start with a reminder **1 hour before** your first assignment in each published service. Use **Reminder times** below the switch to edit or remove that reminder, or add others from **5 minutes** to **3 days** before. Tap a reminder to open the service.

## Standalone demo

Run `npm run dev:web` and [sign in locally](http://localhost:3000/login). Use `alex` or `jordan` with any sample password.

The [Gather project on Vercel](https://vercel.com/finleth/gather) deploys Next.js and NestJS together from the repository root on Node 24. Pushes to `main` on GitHub trigger production builds and the [production migration workflow](docs/integration/hosting.md#automatic-production-migrations). Vercel promotion requires the migration check. The local demo runs without the NestJS API or PostgreSQL.

Signed-out visits to the dashboard and account settings redirect to sign-in. Signup and password recovery remain public.

Use sample information only. The browser checks the selected preview account and simulates email links. It does not store passwords or verify them against an account.

### Try the preview account flow

1. Open [Join Gather](http://localhost:3000/join) or copy the invitation from **People → Invite someone** on the [dashboard](http://localhost:3000/). Family members can share an email address. Password sign-in requires a username that is unique regardless of case.
2. For password signup, complete the form, select **Create account** and follow **Preview verification link**. For Google signup, choose **Continue with Google** below the form. Selecting a sample Google account immediately submits its name and email for admin approval and opens the waiting screen. You can add a phone number after approval.
3. Follow the link on the waiting screen to [sign in](http://localhost:3000/login) as `jordan` in another tab of the same browser. Select **Account approvals**. Approve the request or decline it and reconsider it under **Declined**. The applicant’s tab updates automatically.
4. After approval, the waiting screen opens the [shared workspace](http://localhost:3000/). Members and admins currently see the same pages and actions. Select your initials in the top-right corner and choose [My account](http://localhost:3000/account) or **Sign out**. Your name in the desktop sidebar opens settings directly. Select **Edit profile** beside **My profile** to edit your first name, last name and phone in place. Select **Save** or press Enter to save all three. Select **Cancel** or press Escape to discard the draft. Choose **Workspace** to return.
5. Under **Sign-in details**, choose **Change password**. Enter a sample current password, then a different new password of at least eight characters and its confirmation. **Save password** keeps this tab signed in and signs out other tabs for the same member. **Cancel** or Escape clears the form and keeps you signed in.
6. To try Google sign-in, select **Continue with Google** below the sign-in or forgot-password form. Jordan is already linked. To link another password account, open **Sign-in details** on that account, choose **Link Google**, select an unused sample profile and enter a sample current password. Google-only members can choose **Set up password** in **Sign-in details** to add a unique username and a sample password together. Both sign-in methods then work for the same account.
7. For forgotten passwords, choose **Forgot password?** on the sign-in page. Enter your username and follow the simulated email link. Completing recovery while signed in signs out that member in all tabs, including the current one.

Account details and decisions stay in local storage. Each tab remembers the selected member in session storage. **Reset demo** on the dashboard clears Gather’s sample data, including registrations. The scheduler uses sample assignments. Role restrictions will come later.

### Scheduler preview

- A shared directory and calendar that can be filtered by team tags.
- People can have multiple team tags while their account, segment preferences and unavailable dates stay in one profile.
- Each recurring service has its own schedule and segments. People can opt into a Sunday morning segment without opting into the same segment on Sunday evening or Wednesday evening.
- Services can recur on selected weeks of a weekday or on a specific day of each month. Segments can recur on selected service weeks, which supports alternating plans such as orchestra weeks and congregational singing weeks.
- A service can contain segments from several teams, such as greeters, room setup, music and communion. Segments support a fixed headcount or All available people, with individual date assignments that can be edited from the schedule.
- In Schedule, create a one-off service for a specific date, then add segments. Each segment has its own time, team and staffing. Reopen the service to add more segments or change assignments.
- To add a one-off segment to a generated service, open the service in Schedule and select **Add segment**. The segment stays on that date when you regenerate the schedule and leaves the recurring service unchanged.
- Preview changes are saved in the current browser using local storage.

The preview uses sample data. Google sign-in and linking are simulated locally. Use [local accounts](#local-accounts) for database-backed sign-in. Demo accounts and schedules stay separate.

## Development

### Run everything with Docker

Start Docker Desktop or another Docker engine with Compose v2.17+ and BuildKit. From the repository root run

```sh
docker compose up --build
```

Open [Gather](http://localhost:3000) and the [API health check](http://localhost:3001). The web and API containers share a Node 24 development image. Edits in `apps/web/app` and `apps/api/src` reload automatically. Compose also serves the workspace files in `apps/web/public`, including the service worker. Rerun the command after changing dependencies or files outside these directories. You can leave Node and npm off the host.

Postgres 18 stores data in a named volume. The API receives a `DATABASE_URL` using the Compose hostname `db`. For a local database client, use `postgresql://gather:gather@localhost:5432/gather`. These credentials are for local development only. Compose applies pending Drizzle migrations before starting the API. The [database health check](http://localhost:3001/health/db) verifies the API can read the users table.

Local profile photos work offline and persist in the `profile_photos` Docker volume. With `npm run dev` outside Docker, the API stores them in `apps/api/.gather/profile-photos`.

For optional local configuration, create your ignored `.env` file with `cp -n .env.example .env`. The [example file](.env.example) includes Google SSO and port settings. If another app uses these ports, set `WEB_PORT`, `API_PORT`, or `DB_PORT` in `.env`. For example, `WEB_PORT=3100` changes the web URL to `http://localhost:3100` and updates the API's allowed origin.

- `sh scripts/test-docker.sh` builds and starts the stack in the background. It checks both HTTP endpoints, the database connection, the API watch-mode dependency, the account API through the web proxy and the served service worker. It leaves the stack running.
- `docker compose exec api npm test`, `docker compose exec api npm run typecheck`, and `docker compose exec api npm run lint` run the workspace checks in the image.
- `docker compose down` stops and removes the containers while keeping the database and profile photo volumes.

### Local accounts

Compose and `npm run dev` use the account API. The standalone `npm run dev:web` uses the browser preview. Use synthetic test details locally. No demo accounts or schedules are imported.

Rebuild the containers after changing dependencies, npm scripts, shared schemas or Next.js configuration. If npm reports a missing script or the UI still shows the demo, run `docker compose up -d --build --wait`. This preserves the database volume.

Start the Compose stack. On a fresh database, create the first active admin once by piping a JSON object into the setup command. The following credentials are disposable examples.

```sh
printf '%s\n' '{"username":"localadmin","password":"example-only","firstName":"Test","lastName":"Admin","email":"admin@example.test"}' | docker compose exec -T api npm run admin:setup
```

With Node on the host, pipe the same input into `npm run admin:setup`. The command trusts the operator to confirm the admin email. It refuses to run if any user exists. Keep real passwords out of shell history and command arguments.

### Try the account flow

1. Open [sign-in](http://localhost:3000/login) and use the admin username and password. Sign-in opens the [workspace overview](http://localhost:3000/) with a calendar and your upcoming assignments. Pending requests are in **Account approvals**.
2. From **Overview** or **People**, select **Invite someone** → **Create invitation link** → **Copy link**. Save the link before closing the dialog. Creating another invalidates the old one. A shared link can be used by multiple volunteers.
3. Open the copied link in a separate browser profile or private window. Tabs in one profile share the same account. Register with a unique username and password. Families can share an inbox.
4. Open [Mailpit](http://localhost:8025), find the verification message, and open its link in the volunteer profile. Choose **Verify email**. The original signup tab updates automatically. Use **Resend email** if needed. Only the newest link works and it expires after 24 hours.
5. In the admin workspace, open **Account approvals** in the sidebar or **Approvals** at the top on mobile. **Approve** or **Decline** the request. The **Declined** tab lets you reconsider it. Approval opens the workspace for the volunteer.
6. Select your initials in the top-right corner and choose [My account](http://localhost:3000/account). The same menu includes **Sign out**. Update your name or phone, or change your password. A password change signs out other sessions. For a forgotten password, choose **Forgot password?** on the sign-in screen, enter your username and follow the newest reset link in Mailpit within 30 minutes. Recovery signs out every session for that account.

Use the sidebar or the bottom navigation on mobile to switch between **Overview**, **Schedule**, **Teams** and **People**. Admins also have **Services**, invitations and account approvals. You can bookmark a section such as [Schedule](http://localhost:3000/#schedule). The calendar uses the church timezone. Keyboard users can Tab to the calendar, move between dates with the arrow keys, and select a date with Enter or Space. Home and End move to the beginning and end of the week, while Page Up and Page Down change months.

Schedule and Overview show recurring and dated services to members and admins. Members see published rosters and admins can also review working drafts. The bell shows your active [account and schedule notifications](docs/integration/README.md#notifications-and-delivery). Select an item to mark it read and open its destination, or dismiss it with the × button. Opening the bell alone preserves the unread count. **Mark all as read** keeps the items in the list. Approval requests clear after a decision, welcome notices last seven days and schedule notices clear when the service ends. Everyone with an active account can view approved members and their team memberships in People and see a People preview on Overview. Invitations, account approvals and profile updates use real accounts.

The local app also supports real Google sign-in when configured. See [Google SSO setup](docs/integration/hosting.md#google-sign-in). Enable it with a development OAuth client and an exact callback URL of `http://localhost:3000/api/auth/google/callback`. For Compose, run `cp -n .env.example .env` at the repository root if you do not already have a local `.env` file. Edit `.env` with your real OAuth credentials and enable the flag, then run `docker compose up -d --build --wait`.

```dotenv
NEXT_PUBLIC_GOOGLE_ENABLED=true
GOOGLE_CLIENT_ID=your-development-client-id
GOOGLE_CLIENT_SECRET=your-development-client-secret
```

For direct development, export the variables before running `npm run dev`. Use distinct clients and credentials for local and hosted environments. Never commit the real secret.

- Select **Continue with Google** below the invited signup form. Names and email come from Google, with a short form for missing names. Google-verified Gmail and Workspace addresses enter the approval queue immediately. Other addresses receive a Gather verification email. Every new account still needs admin approval.
- Use **Continue with Google** on sign-in or forgotten password to enter an already linked account.
- In **My account → Sign-in & security**, select **Link Google**, confirm the current password and choose a Google account. This retains the original Gather profile. Google-only members can select **Set up password**, confirm their Google account and add a unique username and password.

Without the web build flag, the Google options show **Unavailable**. The standalone demo simulates Google sign-in, signup and linking. The [API contract](docs/integration/api.md) describes the real account routes.

Compose captures mail locally. Override `SMTP_PORT` and `MAILPIT_PORT` for host ports. For direct development, set `WEB_ORIGIN` to the web origin, `API_ORIGIN` to the internal API origin and `AUTH_SECRET` to a stable random secret if access tokens must survive an API restart. The direct API defaults to a process-local key. Compose uses a development-only key. Production requires HTTPS, a separate secret of at least 32 characters, a database URL and Resend configuration.

### Manage people and account access

Open **People** in the workspace navigation. Members expand another person's row or responsive card to see a linear list of all recurring serving preferences grouped by service, with segment times, teams and recurrence. The expanded list stays inside the card on smaller screens. The Serving column shows up to three badges initially. All members can see the badges, and serving frequencies are visible to the account holder and admins. Unavailable dates display a placeholder until that integration is available.

Select your own entry to open **My account**. The Personal details section manages names and phone, Serving preferences manages teams and selected segments, and Sign-in & security manages authentication. The **My preferences** shortcut opens Serving preferences directly. Admins can manage their own role and status under Account access.

Admins open another person's editor using the pencil button or responsive card. The Account details, Teams and Segments cards share one draft and save atomically. Verified email is read-only. **Back** returns to People, and **Reload latest** resolves a stale revision. Under Account access, select **Make admin**, **Make member**, **Suspend** or **Reactivate** and confirm the change. The Suspend action and confirmation are red. People supports filtering by team.

### Manage teams

Open [Teams](http://localhost:3000/#teams). The database starts with **Music** and **Hospitality**, each with zero members. Select **Join team** to become a member or **Leave team** and confirm to leave. **View people** opens the shared directory filtered to that team. Admins can add teams, edit their names, tag names, colors and descriptions with the pencil icon, and delete teams with no members, recurring segments or upcoming scheduled segments. Admins manage a person’s memberships from their People profile. Membership changes persist across browsers, update People badges and are recorded in the audit log. Notifications about departures that affect assignments will be added with the scheduling integration. Leaving a team or being removed clears its segment preferences. Future-assignment reconciliation will follow with scheduling.

Promote a second admin before circulating the registration link more broadly. Reducing the active admin count through demotion or suspension must leave at least two active admins. A suspension signs the account out of all browser sessions, invalidates outstanding password-reset links and blocks password and Google sign-in. Reactivation restores sign-in access with the saved role, and the member must sign in again. Role changes affect server permissions immediately. Applicants still need approval before access can be managed here.

### Set segment preferences

Open [My account → Serving preferences](http://localhost:3000/account#serving) using your own entry in People or the My preferences button in Teams. Join the teams you want to serve on from the My teams card. The Serving preferences card groups recurring segments from your teams under their service names. All segments are initially unchecked. Select the segments you want to serve in and use the frequency slider for each fixed-headcount segment. A frequency of 100% is the standard rotation, with lower or higher settings guiding less or more frequent assignments. The slider ranges from 5% to 150% in 5-point steps. All-available segments such as the orchestra have an opt-in checkbox and no slider. Choose **Save preferences** to persist your selections across browsers and see a success notification. Unchecking a segment opts out while keeping your team membership. Team memberships and segment preferences are managed in the same account section.

Admins can edit a person's preferences alongside team memberships by opening their People profile. The page shares the original demo’s team checkboxes, service names and frequency sliders. The admin saves all three cards in one action. When an admin removes or reassigns a segment, its opt-ins are cleared. Changing fixed staffing to all-available keeps opt-ins and resets their frequency to 100%. Draft generation uses the saved opt-ins and frequencies.

### Set unavailable dates

In **My account → Serving preferences**, select **Add unavailable dates**. Choose one date or select a start and end for an inclusive range. The calendar highlights your selection. Select **Add** to close the calendar and add the days to your draft. Select a date chip to remove that day. The editor marks pending date edits as **Unsaved date changes** until you choose **Save preferences**. Admins can edit an approved person's unavailable dates in their People profile with **Save changes**. The admin directory shows the number of saved days. The account holder and admins can view the individual dates.

### Manage recurring services

Open [Services](http://localhost:3000/#services) as an admin. Choose **Add service** or **Edit service** to define its name, start time and recurring weekday weeks or monthly date. Expand a service to see its segments and use **Add segment** or the pencil icon to set a name, team, start time, included weeks and staffing. Segment times are relative to the service start, so changing the service time shifts its segments by the same amount. Deleting a service also removes its recurring segments after confirmation. Changes are saved to PostgreSQL and are available in other sessions. Editing a stale service offers a reload.

The initial Sunday morning service repeats every Sunday at 11:00 AM.

| Segment | Team | Time | Weeks |
|---|---|---|---|
| Pick up donuts | Hospitality | 9:30 AM | Every Sunday |
| Greeter | Hospitality | 10:45 AM | Every Sunday |
| Prelude | Music | 10:50 AM | Every Sunday |
| Hymns 1–3 | Music | 11:00 AM | 1st, 3rd, 4th, 5th |
| Orchestra: Hymns 1–3 | Music | 11:00 AM | 2nd |
| Offertory | Music | 11:15 AM | Every Sunday |
| Closing hymn | Music | 11:50 AM | Every Sunday |
| Communion | Music | 11:55 AM | 1st |
| Postlude | Music | 12:00 PM | Every Sunday |

The orchestra segment uses All available people. Other segments start with a target of one person. Edit a recurring segment’s **Duration (minutes)** in Services to set its scheduling interval. Existing segments start with a five-minute duration.

### Assign people and publish rosters

1. As an admin, open [Schedule](http://localhost:3000/#schedule). Open a service and choose **Edit assignments** for a segment, or select **Auto-assign** and choose an inclusive range of up to 12 months.
2. For automatic assignment, choose **Fill vacancies** to keep current assignments, **Regenerate** to rebuild automatic assignments, or **Start over** to rebuild all assignments in working drafts. Review proposed draft changes and staffing shortages before saving.
3. Open a service to review its full roster. **Publish roster** publishes that service. **Publish schedule** reviews and publishes the drafts in a date range. Members continue to see the current published roster while changes are in draft. **Discard draft** restores the published roster or returns the service to unassigned.
4. Use **Edit service**, **Add segment**, or **Cancel service** in the service details to customize a date. The rest of the recurrence follows its template.

Auto-assign balances each recurring segment over the previous 90 days using members' relative frequencies. It skips unavailable dates without building up missed turns, avoids consecutive weeks where possible and considers other work on the team. The calendar can show recurring dates before any roster exists. [Scheduling rules](docs/integration/scheduling.md#rotation-for-fixed-staffing)

### Add service notes

Open a dated service in **Schedule** and choose **Add notes** or **Edit notes**. Any active member can enter hymns, rehearsal instructions or other details before or after assignments are published. Save an empty note to clear it. After the first change, use **View history** to read earlier versions and see who made each change.

Leave **Notify assigned people** checked to send a bell notification to the other members on the published roster. The notification opens the dated service. Assignments can be regenerated without losing its notes.

### Database migrations

The [database schema](apps/api/src/database/schema.ts) includes users, teams, team memberships, service and segment templates, segment preferences, unavailable dates, dated occurrences, rosters and assignments, sessions, invitations, verification tokens, workspace settings, email deliveries, notifications and audit records. Migration `0001_identity` stops if it finds legacy rows. Reconcile their identities explicitly before proceeding. Never import browser preview data.

After editing the schema, run these commands with the API container running.

```sh
docker compose exec api npm run db:generate -- --name=describe_change
# Review the generated SQL in apps/api/drizzle before applying it.
docker compose exec api npm run db:migrate
docker compose exec api npm run test:e2e --workspace @gather/api
```

Commit the migration SQL and metadata alongside the schema change. Run tests only on disposable local PostgreSQL. The schema test rolls back its inserts. The onboarding, Google and account-access integration tests require permission to create and drop temporary databases. They exercise account persistence, session handling, approval, administrative permissions and competing role changes. The onboarding and Google tests simulate SMTP and Google responses.

Hosted releases apply pending migrations through GitHub Actions on `main`. See the [one-time migration workflow setup](docs/integration/hosting.md#automatic-production-migrations) for the GitHub secret and required Vercel deployment check. Run `npm run test:deployment` locally to test the deployment workflow without database credentials.

### Run the apps directly

Install dependencies with `npm install`. Run `docker compose up -d --wait db mailpit` and `npm run db:migrate` from the project root. The API and Drizzle Kit default to the local Gather database on port 5432. Export `DATABASE_URL` in your shell to use a different database, or `DB_PORT` to change the local port.

Run `npm run dev` and leave it running while you edit. It sets `NEXT_PUBLIC_ACCOUNT_MODE=server` for the frontend. The web app refreshes as you save, and the API recompiles and restarts when its source changes. You can skip `npm run build` during development.

The Next.js development badge is disabled so it leaves the mobile Overview button accessible.

- Web app: `http://localhost:3000`
- API health check: `http://localhost:3001`

Use `npm run dev:web` for the standalone demo or `npm run dev:api` for the API alone. With a separately running API, use `NEXT_PUBLIC_ACCOUNT_MODE=server npm run dev:web` to connect the frontend.

Root development, test and build scripts compile `@gather/shared`. Run `npm run build:shared` after editing contracts or before using workspace commands directly.

Run `npm run typecheck` from the project root to check TypeScript in both apps and their tests without building. To check just one app, run `npm run typecheck --workspace @gather/web` or `npm run typecheck --workspace @gather/api`.

Run `npm run lint` to lint both apps and their tests. ESLint checks TypeScript in both workspaces and applies React Hooks and Next.js rules to the web app. Warnings and errors both fail the check. To lint one app, run `npm run lint --workspace @gather/web` or `npm run lint --workspace @gather/api`.

Alongside the [account routes](docs/integration/api.md), the API exposes `GET /` for process health and `GET /health/db` for database readiness.
