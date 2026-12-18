# Test-first implementation roadmap

[Architecture](README.md) · [Database](database.md) · [API](api.md) · [Business rules](scheduling.md)

Deliver one working flow at a time.

## Standalone preview

The [browser walkthrough](../../README.md#try-the-preview-account-flow) covers username sign-in, invitation, verification, approval, reconsideration, profile editing and recovery. The [preview account store](../../apps/web/app/_accounts/preview.ts) uses synthetic data shared across tabs. The dashboard at `/` and account page at `/account` redirect signed-out visitors to `/login` after the browser reads the tab’s session. Signup and recovery remain public. Sign-in and approval take active members and admins to the same dashboard with all admin actions available for UI review. Both use `/account` to edit first name, last name and phone together in one inline form. The profile pencil switches to cancel and save icons in the same header, keeping field positions fixed. Sign-in details show the email and linked methods. Password members also see their read-only username and an inline password change form. The form expands from the password row and opens immediately when reduced motion is enabled. The preview requires a current password and checks that the new password differs and matches its confirmation. The integrated settings form verifies the current password through the API. Forgotten-password recovery starts at sign-in. Applicants still see verification or review status there. The standalone preview exposes the same actions to both roles. A simulated password change keeps the current tab signed in and invalidates the member’s other tabs. Forgotten-password recovery signs out every tab for that member. Other members keep their sessions. Server accounts use session revocation and browser profiles share cookies across tabs. The standalone demo simulates authentication and email in the browser.

Password signup starts with username. **Continue with Google** appears below the main action on `/join`, `/login` and `/forgot-password`. The local chooser uses sample identities. Selecting a Google profile on `/join` immediately submits the sample name and verified email and opens the approval screen. The password form stays independent. Cancelling the chooser preserves its draft. Approved Google members can use **Set up password** on `/account` to add a unique username and password together. The preview stores only the username for this method. Every new member still needs approval. Jordan starts linked. Members with passwords can link a sample identity on `/account` after entering a sample current password. Google sign-in matches by sample ID, so sharing an email cannot link accounts. The server integration verifies Google credentials and requires reauthentication for linking.

Keep the [sign-in and recovery tests](../../apps/web/app/auth.test.tsx), [Google preview tests](../../apps/web/app/google.test.tsx) and [onboarding tests](../../apps/web/app/join/page.test.tsx) as UI references. The integrated app has separate tests and omits sample sign-in hints.

## First milestone — two real accounts in separate browsers

**Progress** — [API integration tests](../../apps/api/test/onboarding.e2e-spec.ts) cover the password journey with independent cookie jars and a real database. The [local setup](../../README.md#local-accounts) includes the initial admin CLI, Mailpit and the same verification page as hosted accounts. Verification, reset and account notices share a branded HTML email layout with a plain-text alternative. [Email template tests](../../apps/api/src/mail/account-mail.spec.ts) cover rendering and Resend routing. Email delivery retries once and records failure. Verification resend is available. Operator retries remain pending.

The [server account UI tests](../../apps/web/app/server-accounts.test.tsx) cover the connected sign-in, signup, waiting, workspace navigation, account settings and recovery screens. Compose and the combined development command select server accounts. The development proxy forwards /api to NestJS. TanStack Query checks waiting applicants every five seconds and admin queues every ten seconds while visible, and refreshes on focus.

When a protected request returns 401, the client attempts to renew the session. If renewal fails, or the retried request still returns 401, the workspace clears cached account data and redirects to `/login`. Account-loading failures without an authentication error still offer a retry.

Active accounts land on Overview at `/`. Select the initials in the top bar for **Account settings** (`/account`) and **Sign out**. The desktop sidebar links directly to settings. Waiting applicants can sign out from their status screen. Schedule, Teams and People use `/#schedule`, `/#teams` and `/#people`. Only admins see Services and Account approvals, issue invitations or review requests. The calendar reads the church timezone from `GET /api/settings`. The local workspace labels read-only sample teams, services, schedules and notifications. Generate events from today through the end of next month with an empty roster and no saved events. The People directory, Overview active count and overview preview use the real People API in both roles. Replace each sample view as its API becomes available. Never use sample records as a fallback for failed requests.

The Overview tip card reserves space to the right of its text for the decorative snowflake on mobile in both workspace modes.

In configured server mode, `/login`, invited `/join` and `/forgot-password` open Google's account chooser from **Continue with Google**. Under **Sign-in details** on `/account`, password users confirm their current password before linking Google. Google-only users confirm their existing Google account before adding a username and password. The returning Google profile uses the same invitation, approval, and session rules as the password flow. Without the web flag, the Google options show **Unavailable**. Only the standalone demo opens the sample account chooser.

[Google provider tests](../../apps/api/src/auth/google-oauth.spec.ts) verify state, signed cookies and token claims. [Google integration tests](../../apps/api/test/google.e2e-spec.ts) cover real database registration, approval, shared-email isolation, suspension, linking, password setup and incomplete profiles with mocked Google responses. [Google UI tests](../../apps/web/app/google-server.test.tsx) exercise the connected sign-in and settings actions. [Configure Google](hosting.md#google-sign-in) and check the real provider redirect before release.

**Hosted milestone** — [Hosted accounts](hosting.md) use Vercel Services, Neon and Resend. The standalone demo runs locally. Google sign-in and explicit linking are implemented and require OAuth configuration.

### Acceptance checks

An admin created by CLI copies a revocable invitation. In a different browser a volunteer registers with a username and password, verifies through Mailpit and sees a waiting screen. The admin sees the verified request and approves it. The volunteer can then browse the sample schedule without admin controls. Reload both browsers and restart the API to prove persistence.

1. Start with failing API and UI tests for the above journey, including unverified access denial. Replace browser-only assertions in [join tests](../../apps/web/app/join/page.test.tsx) as the real behavior lands. Preserve the cross-tab refresh expectation through polling or focus refetch.
2. Add workspace contracts, same-origin /api routing, the identity migration, singleton settings, audit records and a one-time admin CLI. Test duplicate usernames differing only by case, two accounts sharing an email, simultaneous bootstrap attempts and a revoked invitation.
3. Build registration, verification, password login, refresh, logout, password recovery, waiting screen, approval and declined state. Exercise actual PostgreSQL constraints and cookie behavior. Capture local mail without external delivery. Test expired and replayed tokens, rate limits, email failure and session revocation.
4. Add TanStack Query, authenticated navigation, empty states and distinct admin and member views. Prove pending and declined users cannot fetch workspace data by calling the API directly. Keep sample people and assignments out of authenticated views. Never write sample teams or schedules to the API.
5. Keep the existing preview available only as an isolated local development fixture until cutover. Do not import localStorage as real accounts, mix sample data into server state or clear unrelated browser storage.

## Second milestone — account completion

**Implemented** — The [People directory](../../apps/web/app/_people/ServerPeopleDirectory.tsx) uses the standalone demo's table layout for members and admins. `GET /people` returns active accounts and adds management fields and suspended accounts for admins. The Overview uses the same data. Events, teams and unavailable dates display placeholders, with team filtering planned for the next milestone. Admins can promote, demote, suspend and reactivate accounts directly from each row. Changes use revisions, confirmation dialogs and a transactional two-active-admin safeguard. The [account access integration test](../../apps/api/test/access.e2e-spec.ts) checks both directory projections, direct permissions, private fields, the bootstrap exception, session revocation, reactivation, stale writes, audit attribution and competing reductions. [Server account UI tests](../../apps/web/app/server-accounts.test.tsx) cover the shared directory layout, confirmation, refresh after conflicts, suspension, reactivation and self-demotion. Google integration tests verify that suspending through the account API revokes existing sessions and blocks new Google sign-in until reactivation. Revoked sessions cannot refresh after reactivation.

## Subsequent milestones

| Order | Write failing tests for | Ship when |
|---|---|---|
| 2. Account completion (implemented) | Google signup and linking in both directions, matching family email, suspended Google sign-in, credential and access audit entries, administrative suspensions, competing demotions and private fields | Both login methods and access controls work. One admin can bootstrap the second and concurrent changes cannot reduce two to one. |
| 3. Teams and settings (next) | Free membership, identity-scoped caches, optimistic rollback, zero-team viewer, admin removal, blocked deletion, church timezone | Directory team memberships and team screens respect privacy and persist across browsers. |
| 4. Services and participation | Conditional weeks, monthly bounds, signed offsets, per-segment frequencies, blackout ranges, scheduled sabbaticals | Editors and preferences use real data. Joining reveals segments with none preselected. |
| 5. Draft scheduling | Port [preview regression cases](../../apps/web/app/page.test.tsx) to pure engine tests first. Cover three modes, overlapping teams, back-to-back and overnight intervals, DST, moved dates, stable tie breaks, canceled children and filtered edits | NestJS owns generation. Benchmark a 12-month run at four weekly services with ten segments each and representative volunteers. Confirm draft isolation and stale-save rejection. |
| 6. Publication and changes | Range vs individual publishing, retries, published regeneration rejection, explicit fill, template exceptions, duplicate without roster, moves, cancellation, assignment loss and phone/email privacy | Members see published assignments and affected users receive consolidated notices. All membership and availability changes reconcile future work transactionally. |
| 7. Volunteering and reminders | Race two claims on a real database, explicit extra volunteering, withdrawal exclusion and reclaim, sabbatical volunteering, suggestions, reminder deduplication, focus refresh and read-all | Competing claims resolve correctly and a fake clock proves reminders appear only when due. No scheduling emails or SMS leave the system. |
| 8. Release | Local and production Docker Compose smoke tests, hosted preview routing, OAuth callback isolation, quota estimates, backup restoration and migration rollback rehearsal | Both hosting options pass the same independent-browser test. Confirm email domain, provider eligibility, budgets and access to backups before launch. |

Implement notification and audit writes with each originating feature. The full notification screen lands later. Defer the audit screen, worker queue and external SMS transport.

## Checks for every implementation increment

The [module tests](../../apps/api/src/feature-modules.spec.ts) check that each HTTP feature resolves its own dependencies and that anonymous requests cannot read workspace data. The [schedule tests](../../apps/web/app/_scheduling/schedule.test.ts) cover sample generation and filtering. The [segment editor tests](../../apps/web/app/_services/SegmentForm.test.tsx) cover validation and edits to recurring service weeks.

- Run the smallest relevant failing test, implement the change, rerun it and refactor with the suite green. Test shared Zod contracts at both client and server boundaries.
- Run npm test, npm run typecheck and npm run lint at the repository root. Add shared package checks to the workspace scripts when introduced.
- For SQL and API changes, generate and review migrations, apply them to a disposable database, and run npm run test:e2e --workspace @gather/api against it. Use separate connections to verify real write races. Never point tests at production.
- Before release, verify production builds, migrations from the previous release and the empty database bootstrap. Keep schema changes backward-compatible through cutover. Roll back application builds first when compatible. For destructive migrations, verify a restore point and rehearse recovery before proceeding.

## Confirm before the affected milestone

- How many active volunteers and simultaneous admins should seed the load test? Use synthetic data until known.
- Resend has verified `gather.warnerchurch.com`. Check expected signup volume against the daily sending quota before circulating the invitation.
- Proposed defaults for review include explicit confirmation to volunteer above target after a claim race, resolving ambiguous local times before saving, and flagging active recurring dependencies when deleting an otherwise empty team.
