# Test-first implementation roadmap

[Architecture](README.md) · [Database](database.md) · [API](api.md) · [Business rules](scheduling.md)

Deliver one working flow at a time.

## UI review before integration

The [browser walkthrough](../../README.md#try-the-account-flow) covers username sign-in, invitation, verification, approval, reconsideration, profile editing and recovery. The [preview account store](../../apps/web/app/_accounts/preview.ts) uses synthetic data shared across tabs. The dashboard at `/` and account page at `/account` redirect signed-out visitors to `/login` after the browser reads the tab’s session. Signup and recovery remain public. Sign-in and approval take active members and admins to the same dashboard with all admin actions available for UI review. Both use `/account` to edit first name, last name and phone together in one inline form. The profile pencil switches to cancel and save icons in the same header, keeping field positions fixed. Sign-in details show the email and linked methods. Password members also see their read-only username and an inline password change form. The form expands from the password row and opens immediately when reduced motion is enabled. The preview requires a current password and checks that the new password differs and matches its confirmation. Server verification of the current password is pending. Forgotten-password recovery starts at sign-in. Applicants still see verification or review status there. Role enforcement remains part of integration. A simulated password change keeps the current tab signed in and invalidates the member’s other tabs. Forgotten-password recovery signs out every tab for that member. Other members keep their sessions. Replace this preview behavior with server-side session revocation on integration. No server authentication, actual mail or database writes occur in this flow.

Password signup starts with username. **Continue with Google** appears below the main action on `/join`, `/login` and `/forgot-password`. The local chooser uses sample identities. Selecting a Google profile on `/join` immediately submits the sample name and verified email and opens the approval screen. The password form stays independent. Cancelling the chooser preserves its draft. Approved Google members can use **Set up password** on `/account` to add a unique username and password together. The preview stores only the username for this method. Every new member still needs approval. Jordan starts linked. Members with passwords can link a sample identity on `/account` after entering a sample current password. Google sign-in matches by sample ID, so sharing an email cannot link accounts. Production integration must verify Google credentials and require reauthentication for linking.

Keep the [sign-in and recovery tests](../../apps/web/app/auth.test.tsx), [Google preview tests](../../apps/web/app/google.test.tsx) and [onboarding tests](../../apps/web/app/join/page.test.tsx) as UI references. Replace the simulated actions and tab selection with server-backed identity and protected navigation after UI review. Remove sample sign-in hints from the integrated app.

## First milestone — two real accounts in separate browsers

An admin created by CLI copies a revocable invitation. In a different browser a volunteer registers with a username and password, verifies through Mailpit and sees a waiting screen. The admin sees the verified request and approves it. The volunteer can then open an empty workspace. Reload both browsers and restart the API to prove persistence.

1. Start with failing API and UI tests for the above journey, including unverified access denial. Replace browser-only assertions in [join tests](../../apps/web/app/join/page.test.tsx) as the real behavior lands. Preserve the cross-tab refresh expectation through polling or focus refetch.
2. Add workspace contracts, same-origin /api routing, the identity migration, singleton settings, audit records and a one-time admin CLI. Test duplicate usernames differing only by case, two accounts sharing an email, simultaneous bootstrap attempts and a revoked invitation.
3. Build registration, verification, password login, refresh, logout, password recovery, waiting screen, approval and declined state. Exercise actual PostgreSQL constraints and cookie behavior. Capture local mail without external delivery. Test expired and replayed tokens, rate limits, email failure and session revocation.
4. Add TanStack Query, authenticated navigation, empty states and distinct admin and member views. Prove pending and declined users cannot fetch workspace data by calling the API directly. Never show sample people or sample schedules in authenticated views.
5. Keep the existing preview available only as an isolated local development fixture until cutover. Do not import localStorage as real accounts, mix sample data into server state or clear unrelated browser storage.

## Subsequent milestones

| Order | Write failing tests for | Ship when |
|---|---|---|
| 2. Account completion | Direct signup with a verified Google profile, explicit linking in both directions, matching family email without merging, suspensions, competing demotions, private fields, audit entries | Both login methods and access controls work. One admin can bootstrap the second and concurrent changes cannot reduce two to one. |
| 3. Teams and settings | Free membership, identity-scoped caches, optimistic rollback, zero-team viewer, admin removal, blocked deletion, church timezone | Real directory and team screens respect privacy and persist across browsers. |
| 4. Services and participation | Conditional weeks, monthly bounds, signed offsets, per-segment frequencies, blackout ranges, scheduled sabbaticals | Editors and preferences use real data. Joining reveals segments with none preselected. |
| 5. Draft scheduling | Port [preview regression cases](../../apps/web/app/page.test.tsx) to pure engine tests first. Cover three modes, overlapping teams, back-to-back and overnight intervals, DST, moved dates, stable tie breaks, canceled children and filtered edits | NestJS owns generation. Benchmark a 12-month run at four weekly services with ten segments each and representative volunteers. Confirm draft isolation and stale-save rejection. |
| 6. Publication and changes | Range vs individual publishing, retries, published regeneration rejection, explicit fill, template exceptions, duplicate without roster, moves, cancellation, assignment loss and phone/email privacy | Members see published assignments and affected users receive consolidated notices. All membership and availability changes reconcile future work transactionally. |
| 7. Volunteering and reminders | Race two claims on a real database, explicit extra volunteering, withdrawal exclusion and reclaim, sabbatical volunteering, suggestions, reminder deduplication, focus refresh and read-all | Competing claims resolve correctly and a fake clock proves reminders appear only when due. No scheduling emails or SMS leave the system. |
| 8. Release | Local and production Docker Compose smoke tests, hosted preview routing, OAuth callback isolation, quota estimates, backup restoration and migration rollback rehearsal | Both hosting options pass the same independent-browser test. Confirm email domain, provider eligibility, budgets and access to backups before launch. |

Implement notification and audit writes with each originating feature. The full notification screen lands later. Defer the audit screen, worker queue and external SMS transport.

## Checks for every implementation increment

- Run the smallest relevant failing test, implement the change, rerun it and refactor with the suite green. Test shared Zod contracts at both client and server boundaries.
- Run npm test, npm run typecheck and npm run lint at the repository root. Add shared package checks to the workspace scripts when introduced.
- For SQL and API changes, generate and review migrations, apply them to a disposable database, and run npm run test:e2e --workspace @gather/api against it. Use separate connections to verify real write races. Never point tests at production.
- Before release, verify production builds, migrations from the previous release and the empty database bootstrap. Keep schema changes backward-compatible through cutover. Roll back application builds first when compatible. For destructive migrations, verify a restore point and rehearse recovery before proceeding.

## Confirm before the affected milestone

- How many active volunteers and simultaneous admins should seed the load test? Use synthetic data until known.
- Does the church control a sending domain? Decide between Resend and an existing provider after checking DNS and expected signup volume.
- Proposed defaults for review include explicit confirmation to volunteer above target after a claim race, resolving ambiguous local times before saving, and flagging active recurring dependencies when deleting an otherwise empty team.
