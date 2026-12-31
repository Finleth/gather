# First-party REST contract

[Integration plan](README.md) · [Scheduling rules](scheduling.md) · [Database](database.md)

Paths below are relative to `/api`. Nine controllers implement the account, team, recurring service, schedule and inbox flows. Other routes and the full error format are planned. The [health checks](../../apps/api/src/app.controller.ts) remain at their original paths.

| Controller | Implemented operations |
|---|---|
| [Accounts](../../apps/api/src/accounts/accounts.controller.ts) | Password signup, email verification and resend, invitation rotation, approval listing and decisions |
| [Auth](../../apps/api/src/auth/auth.controller.ts) | Login, refresh, logout, forgot password and reset password |
| [Google](../../apps/api/src/accounts/google.controller.ts) | Google sign-in, invited signup, missing profile details, explicit linking and password setup |
| [Users](../../apps/api/src/users/users.controller.ts) | GET and PATCH `/me`, POST `/me/password`, GET `/people`, GET `/admin/users`, GET and PATCH `/admin/users/{id}/profile`, PATCH `/admin/users/{id}/access` |
| [Notifications](../../apps/api/src/notifications/notifications.controller.ts) | List active notifications, mark one or all read and dismiss an item |
| [Settings](../../apps/api/src/settings/settings.controller.ts) | GET `/settings` |
| [Teams](../../apps/api/src/teams/teams.controller.ts) | GET and POST `/teams`, GET, PATCH and DELETE `/teams/{id}`, member join and leave, admin member removal |
| [Services](../../apps/api/src/services/services.controller.ts) | GET and POST `/services`, GET, PATCH and DELETE `/services/{id}`, POST, PATCH and DELETE recurring segments |
| [Schedules](../../apps/api/src/scheduling/schedules.controller.ts) | Read the calendar, edit dated services, assign people, publish and discard roster drafts |

All nine controllers apply the [request guard](../../apps/api/src/auth/request.guard.ts). The [session service](../../apps/api/src/auth/session.service.ts) checks the current database session and enforces self, member or admin access on protected operations.

Send the configured Origin and X-Gather-Request header with value 1 for every POST, PATCH or DELETE. The API limits each mutation route to 20 requests per minute per source IP in one process. A development proxy can share a single IP across callers. Review proxy trust and shared throttling before deployment. Cookies use the /api path, HttpOnly and SameSite=Lax, with Secure on HTTPS. Refresh rotates the credential without extending the original 30-day lifetime.

Rotation returns an inviteToken for registration. Verification emails carry a 24-hour token in the URL fragment. The /verify-email page in server mode sends it only on confirmation. The standalone demo keeps that route unavailable. Invite links use `/join#invite=…` and recovery links use `/reset-password#token=…`. The browser removes fragments after reading them. GET /me returns only status before approval. Active accounts receive their own profile, nullable username, Google-linked flag, ID, revision and admin flag. PATCH /me requires firstName, lastName, phone (empty to clear) and expectedRevision. A stale revision returns 409. Email changes are pending. GET /settings currently returns the church timezone. Build one feature at a time with shared Zod contracts and real HTTP tests. Do not expose Drizzle rows directly.

## Conventions

- JSON uses camelCase, UUID identifiers, YYYY-MM-DD church dates, HH:mm wall times, ISO instants with offsets and signed minute offsets. Use inclusive date ranges. Return arrays in an items field with optional nextCursor for paged lists.
- Member means an approved, active account. Admin includes member capabilities. Use the authenticated subject for self-service operations. Check object access on the server and filter private fields before serialization. Pending sessions can only inspect their own status and perform necessary account operations.
- Return 200 with canonical state for updates, 201 for creation, 204 for empty success and 202 for generic recovery acknowledgments. Use 400 for invalid data, 401 for missing authentication, 403 for insufficient permissions, 404 for missing or hidden records, 409 for stale state or business conflicts and 429 for throttling.
- Return structured errors with code, message and optional field errors, currentRevision or authorized conflict details. Keep responses free of other members' private availability reasons.
- Use an integer revision on editable aggregates. Require expectedRevision in the body for existing aggregate edits or as a query parameter on DELETE. Under lock reject stale writes with 409 and preserve the user's unsaved input. Changes to child segments or assignments advance the occurrence revision. Self-service claims recheck current eligibility atomically.
- Use an Idempotency-Key when confirming automatic assignment. Publication checks the reviewed revisions and draft set before writing. Replay the previous result for a matching actor, key and request. Reject key reuse with different input. Reauthorize before returning any result.
- For bulk changes, moves and destructive edits, support previewOnly and return effects, warnings and a preview token bound to the actor, inputs and affected revisions. Recompute on confirmation. Reject changed previews and never allow warnings to bypass a hard block.

## Account and access

| Method and path | Access and behavior |
|---|---|
| POST /auth/register | Public with valid invite. Accept inviteToken, firstName, lastName, email, optional phone, username and password. Return unverified state. |
| POST /auth/google/start | Public. Accept `{ "intent": "login" }` or `{ "intent": "signup", "inviteToken": "…" }`. Validate the invitation for signup. Return 200 with the Google authorization `url` and set the OAuth flow cookie. |
| GET /auth/google/callback | Validate browser-bound state, exchange the one-use code and verify the Google ID token. For login, issue a session for the linked subject. For signup, recheck the invitation and register the provided profile or issue a short-lived profile completion cookie. For linking and password setup, require the same active Gather session. Redirect with 303 to `/google/return` with the result in its fragment. |
| GET /auth/google/profile, POST /auth/google/register | Require the signed signup cookie. GET returns Google email, firstName and lastName. POST accepts firstName and lastName, fills missing names, rechecks the invitation, creates the account, issues a session and returns 201 with status. |
| POST /auth/verify-email, /auth/resend-verification | Consume token or request resend for the current unverified applicant using the signup session. Issue one admin review notification on verification. |
| POST /auth/login, /auth/refresh, /auth/logout | Username and password login, refresh rotation or session revocation. Set or expire cookies. |
| POST /auth/forgot-password, /auth/reset-password | POST a username for a generic 202 response. Verified password accounts receive a 30-minute single-use link. Submit token and newPassword for 204. A new request supersedes older links. A successful reset revokes all sessions for the affected user. |
| GET /me | Own status and permitted capabilities. Include personal settings only for approved users. Return a nullable username and `googleLinked` for active accounts. Keep the Google subject private. |
| PATCH /me | Update own profile. Verify changed email before replacing the verified address when email changes are implemented. |
| POST /me/avatar | Active member. Upload one multipart `photo` field up to 4 MiB. Accept JPEG, PNG or WebP. Store a 256 × 256 WebP thumbnail and return 200 with the new `avatarUrl`. Invalid content returns 400, oversized files return 413 and storage failures return 503. |
| DELETE /me/avatar | Active member. Remove own photo. Return 200 with `avatarUrl: null`, including when the member has no photo. |
| POST /me/google/start | Active member. Accept `{ "intent": "link", "currentPassword": "…" }` to reauthenticate a password account and begin explicit Google linking, or `{ "intent": "password" }` to confirm the already linked Google subject before password setup. Return 200 with authorization `url`. |
| POST /me/link-password | Active Google-only account. Require the recent Google proof cookie for this session. Accept username and newPassword. Add the unique username and password hash together, keep the Google identity and current session, and return 204. A taken username returns 409. |
| POST /me/password | Active password account. Verify currentPassword against the stored hash, validate newPassword, then update the hash and revoke only the other sessions in one transaction. Keep the current session signed in. Failed validation leaves sessions intact. |
| POST /admin/registration-link/rotate | Admin. Issue new shared /join link and revoke the previous token. Keep invite secrets out of logs. |
| GET /admin/approvals?status=pending | Admin. Verified pending or retained declined accounts. |
| POST /admin/approvals/{id}/approve, /admin/approvals/{id}/decline | Admin. Apply decision, record audit and notify the applicant. |
| GET /admin/users | Admin. Return approved and suspended accounts with `id`, `firstName`, `lastName`, `email`, `status`, `isAdmin`, `revision` in `items`. Exclude usernames, phone numbers, Google subjects, credentials and tokens. |
| GET /admin/users/{id}/profile | Admin. Return a single approved or suspended account with the managed account fields, nullable `phone`, current `teamIds`, live `teams` catalog (id, name, shortName, color), all live recurring `segments` and the subject’s `preferences` and `unavailableDates`. Return 404 for an applicant or unknown ID. |
| PATCH /admin/users/{id}/profile | Admin. Accept `firstName`, `lastName`, `phone` (empty to clear) and `expectedRevision`, with the same field validation as PATCH /me. Optionally include `teamIds` as a unique array of live team UUIDs to replace the person’s memberships. An empty array clears memberships and omission preserves them. Optionally include `preferences` to replace segment opt-ins after applying the team changes. Optionally include `unavailableDates` to replace the person’s saved days. Apply all profile edits in the same transaction. Return the canonical managed profile. Reject a stale revision (`STALE_REVISION`) or unavailable selected team (`TEAM_NOT_AVAILABLE`) with 409 and an applicant or unknown ID with 404. Email is read-only. |
| PATCH /admin/users/{id}/access | Admin. Accept `status` (`active` or `suspended`), `isAdmin` and `expectedRevision`. Return the canonical managed account. Reject applicant status changes, stale revisions and reductions below two active admins with 409. Return 404 for an unknown account. |
| GET /settings, PATCH /settings | Members read workspace timezone. Admin edits it after reviewing impact. |

Access changes lock the workspace, recheck the acting admin, lock the target and write role/status changes, audit entries and revision atomically. If an active admin would be demoted or suspended, at least two active admins must remain. Bootstrap can begin with one active admin and promote a second. A suspended account retains its saved role unless explicitly changed. Suspension revokes all of the account's sessions and unused reset tokens. Reactivation permits a fresh sign-in. Unchanged requests return the current record without advancing its revision. Conflict codes are `STALE_REVISION`, `ACTIVE_ADMIN_MINIMUM` and `ACCOUNT_NOT_APPROVED`. Directory and schedule access follow their separate member-facing contracts.

Administrative profile writes use the same workspace and target locks, recheck the acting admin, and share the user revision with personal profile, access, membership and preference changes. A profile save updates contact details, memberships and preferences atomically and advances the user revision once when any changes. Contact edits record `profile.admin_update`. Membership edits record `team.add` or `team.remove` for each changed team. Notifications about removed assignments will be introduced with the scheduling integration. An unchanged request with a current revision returns the existing profile. Names and phone numbers can be changed independently of sign-in credentials and account access.

The server OAuth flow uses authorization code, PKCE, a random state and nonce, and signed, HTTP-only cookies that expire after ten minutes. The callback verifies the Google JWT signature, issuer, audience, expiry, subject and nonce. The code exchange and provider credentials remain on the API. Google identity is resolved by the unique subject. Shared email never merges accounts. For invited signup, an authoritative verified Gmail or Workspace address starts pending and triggers the normal admin review notice. Other addresses follow Gather's email verification flow. Access to protected resources depends on the existing status and session checks. The Google callback is a GET because Google redirects the browser to it. The state check protects the callback, while the standard origin and request-header guard applies to the flow start and all follow-up POSTs.

## Directory and participation

| Method and path | Access and behavior |
|---|---|
| GET /people | Member. Return `canManageAccess: false` and active accounts' `id`, `firstName`, `lastName`, `isAdmin`, `status`, `teamIds` and `eventBadges` in `items`. Each event badge contains the live opted-in segment’s `id`, `name` and `details` with `serviceId`, `serviceName`, `teamId`, local `time` (HH:mm), `repeatMode`, `day`, `dayOfMonth` and applicable `weeksOfMonth` for weekday recurrence. Badges are ordered by recurring service and segment start time. An empty array indicates no opt-ins. Include `teams` with live IDs, names, short names and colors. Admin responses return `canManageAccess: true`, include suspended accounts and add `email`, `revision` and `unavailableDateCount` (the number of saved days). Both responses exclude individual unavailable dates, usernames, credentials, phone numbers and serving frequencies. |
| GET /people?teamId=… | Filter accounts by membership of the specified live team UUID. The team catalog and role projection remain available. |
| GET /people/{id}/avatar/{version} | Active member. Return the current WebP photo of an active member. Removed, replaced and unavailable member photos return 404. After checking access and version, return 304 for a matching ETag. |

`GET /me` and `GET /people` omit `avatarUrl` when there is no visible photo. A supplied URL points to the authenticated Gather image endpoint. The API never returns a Blob credential or storage URL to the browser.
| GET /teams, GET /teams/{id} | Member. Return live teams with names, short names, colors, description, revision, member count and whether the caller joined. Detail adds the permitted roster. Members see active members, while admins also see suspended members. Personal preferences are returned only by the participation endpoint. |
| POST /teams, PATCH /teams/{id}, DELETE /teams/{id} | Admin. Create with name, shortName, color and description. PATCH also requires expectedRevision. DELETE takes expectedRevision in the query and returns 204. Enforce unique live names regardless of case and block deletion if memberCount is nonzero or a live recurring segment refers to the team. |
| POST /teams/{id}/join, /teams/{id}/leave | Member self-service. Join with `{}` and leave with `{ "confirmed": true }`. Return the canonical team view. Repeated requests are idempotent. Actual changes advance the team and affected user revisions. Leaving clears the team’s segment opt-ins. Assignment previews and reconciliation will be added with scheduling. |
| POST /admin/teams/{id}/members/{userId}/remove | Admin. Accept `{ "confirmed": true }` and return the canonical team view. Remove the subject's membership and segment preferences for that team, and advance the team and affected user revisions if changed. |
| GET /me/participation, PATCH /me/participation | Active member. Read the caller’s available segments, preferences and unavailable dates. PATCH replaces the segment selection using `expectedRevision` and `preferences` and can also replace unavailable dates. Removing preferences preserves commitments when assignments are integrated. |
| GET /me/commitments?date=YYYY-MM-DD | Active member. Return the caller’s own current published assignments whose segment intervals overlap the requested church-local date. Each item includes the assignment `id`, segment `name`, `serviceName`, `teamName`, and the ISO instants `startAt`, `endAt` and `serviceEndAt`. `serviceEndAt` is the latest uncanceled segment end or the scheduled service start if it is later. Items are ordered by segment start time. Removed assignments and canceled segments or services are excluded. |
| GET /admin/users/{id}/participation, PATCH /admin/users/{id}/participation | Admin. Same contract for an approved or suspended account. Return 404 for an unknown account or applicant. |
| POST /me/sabbaticals, PATCH /me/sabbaticals/{id} | Member. Start, schedule or end a sabbatical. Preview affected commitments. |

The [participation schema](../../packages/shared/participation.ts) returns the account `revision`, `segments` (id, name, teamId, teamName, serviceId, serviceName and staffingMode), `preferences` and `unavailableDates`. The personal and administrative participation endpoints include only segments from the subject’s live memberships. The admin profile includes all available segments so the admin may select preferences while adding teams. Each selected preference has `segmentId`, `teamId` and `frequencyPercent` (5–150 in steps of 5, default 100 when selected). All-available segments use 100. Missing preferences mean opted out. A PATCH replaces the selection, validates eligibility and rejects duplicate IDs, invalid frequencies, stale revisions or unavailable segments. An actual preference change advances the account revision and records the actor and subject in `participation.update`. Removing a membership clears its preferences automatically. Reassigning or removing a template clears affected preferences and changes to all-available staffing reset affected frequency values to 100, advancing the affected user revisions.

`unavailableDates` is a sorted list of unique church-local calendar dates in YYYY-MM-DD format. In a PATCH, omission preserves the list and an empty array clears it. The browser expands inclusive ranges and removes individual days before saving. Invalid dates and duplicates return 400. A save that changes preferences and dates advances the account revision once. Date changes record `availability.update` with the actor and subject. Assignment reconciliation will follow with dated scheduling.

Admins can use planned sabbatical routes with /admin/users/{userId} replacing /me. Log actor and subject separately.

## Recurring services and scheduling

Recurring definitions use the [shared service schemas](../../packages/shared/services.ts). Service reads return `id`, `name`, `time` in `HH:mm`, `repeatMode`, `day`, `weeksOfMonth`, `dayOfMonth`, `revision` and `segments` (list wraps services in `items`). For `weekday`, `day` is 0–6 (Sunday first), `weeksOfMonth` contains distinct ordinals 1–5, and `dayOfMonth` is null. For `monthly-date`, `day` is null, `weeksOfMonth` is empty, and `dayOfMonth` is 1–31. Create sends the recurrence fields and name; patch also sends `expectedRevision`.

A segment has `id`, `name`, `teamId`, signed `startOffsetMinutes`, `durationMinutes` from 1 to 1,440, `weeksOfMonth` and `staffing` with `mode` and `count`. Count mode requires a positive headcount, while all mode uses null. Segment create and update send those fields except `id`, together with the parent `expectedRevision`. Omitting the duration defaults a new segment to five minutes and preserves the duration of an existing segment. Segment deletion uses the parent revision in the query. Segment changes return the canonical parent, including the segment collection and revised revision. The segment must start on the service day and recur on at least one selected service week when saved. Monthly-date services ignore conditional weeks. Service edits keep segment offsets and reject time changes that would place a segment outside the service day. Deleted services and segments are archived, and a missing or archived parent or segment returns 404. A stale revision, unavailable team or out-of-day service change returns 409.

The dated schedule and roster routes use [shared schedule schemas](../../packages/shared/schedules.ts).

Recurring segment reads and writes support a nullable `assignmentLink` with a `mode` of `preferred` or `required` and an ordered `sourceSegmentIds` array. Omit it on an update to preserve the link, or send null to clear it. The target and every source must have single-person staffing in the same live service. An invalid source, a cycle or changing linked staffing away from one person returns 400. Archiving a source removes it from dependent links and clears a link when its last source is removed.

Recurring segment writes accept an optional `printName` of 1–100 characters after trimming. Omit it to preserve the saved value on update, or send null to clear it. Recurring segment and materialized occurrence reads include the configured print name when present. The print preview requests `includeDrafts=false` and uses occurrences with a published roster.

| Method and path | Access and behavior |
|---|---|
| GET /services, GET /services/{id} | Admin reads recurring definitions with conditional weeks and staffing. |
| POST /services, PATCH /services/{id}, DELETE /services/{id} | Admin creates, edits or archives a recurring definition. Delete requires expectedRevision, archives its segments and returns 204. |
| POST /services/{id}/segments, PATCH or DELETE /services/{id}/segments/{segmentId} | Admin manages recurring segments using the parent revision. |
| GET /schedules?from=…&to=…&teamId=… | Members see the calendar and published rosters. Admins can send `includeDrafts=true` to include working rosters. Team filtering projects the response. A segment includes `isMyAssignment: true` when the caller has an active assignment in its current published roster. The field is omitted for other segments, including canceled segments and segments of canceled services. Draft rosters do not affect this field. |
| GET /occurrences/{id} | Returns the full dated service. Members see published assignments and admins see the working draft when present. |
| GET /occurrences/{id}/notes | Active member. Returns `{ current }` with the latest note revision or null for a service with no history. |
| PATCH /occurrences/{id}/notes | Active member. Sends `expectedRevision` (0 for a new note), `text` (up to 4,000 characters) and optional `notify` (defaults to true). Empty or whitespace-only text clears the note. Returns `{ current }`. A stale revision returns 409 with `STALE_SERVICE_NOTES`. A changed note with `notify` enabled stages bell notices and attempts push after commit for eligible published assignees other than the editor. |
| GET /occurrences/{id}/notes/history | Active member. Returns `{ items }` of note revisions in newest-first order. |
| POST /schedules/generate | Admin previews or saves assignments in an inclusive range with mode `fill`, `regenerate` or `reset`. Fill can draft additions to a published roster. |
| GET /occurrences/{id}/segments/{segmentId}/candidates | Admin reads active team members for manual assignment. |
| PATCH /occurrences/{id}/segments/{segmentId}/assignments | Admin sends `expectedRevision`, `userIds` and optional `confirmWarnings`. Saves the segment roster in a working draft. |
| POST /occurrences/{id}/publish, /occurrences/{id}/discard-draft | Admin sends `expectedRevision`. Returns the updated occurrence. |
| POST /schedules/publish | Admin sends `from`, `to` and the reviewed `occurrences` with IDs and revisions. Returns the published count, or 409 if the draft set changed. |
| PATCH /occurrences/{id} | Admin sends `expectedRevision` and a `kind` of `details`, `cancel` or `restore`. Details accept name, date and time and preserve the original recurrence key. |
| POST /occurrences/{id}/segments | Admin adds a dated segment with name, team ID, start offset, duration, staffing and expected revision. |
| POST /assignments/{id}/withdraw | Member owning the assignment. Remove immediately, exclude from autofill and alert admins. |
| GET /vacancies, GET /segments/{id}/suggestions | Member sees eligible openings. Admin sees suggested replacements for a dated segment. |
| POST /segments/{id}/claim | Member. Intent is fill or volunteer. Check eligibility under lock. Return current roster or a conflict when an opening has already closed. |
| GET /notifications | Active member. Returns server time and the recipient’s active items, newest first. Service notes items include an `occurrenceId` for direct navigation. |
| POST /notifications/{id}/read, /notifications/read-all | Mark the recipient’s visible item or all current items read. Returns 204. |
| POST /notifications/{id}/dismiss | Hide the recipient’s visible item. Returns 204. |
| GET /me/push-subscriptions | Lists the active member's devices, with ID, label, endpoint fingerprint and whether each device belongs to the current session. Includes the public VAPID key, or null when push is unavailable. |
| POST /me/push-subscriptions | Registers a browser subscription for the active session. Requires the displayed user ID, endpoint, subscription keys and device label. Returns 204. |
| DELETE /me/push-subscriptions/{id} | Removes a device owned by the member. Returns 204. |
| POST /me/push-subscriptions/{id}/test | Requests a fixed test alert for a device registered to this active session. Returns 204 when accepted by the push provider. An invalid or expired subscription returns 404. A transient failure returns 502. |
| GET /me/push-preferences | Active member. Returns `{ disabledKinds }` for the current account. An empty array means every type is enabled on its registered devices. |
| PATCH /me/push-preferences | Active member. Sends `{ userId, kind, enabled }` to set one type. The user ID must match the signed-in account. Returns 204. See the [allowed kinds](../../packages/shared/push.ts). |
| GET /me/serving-reminder-preferences | Active member. Returns `{ enabled, reminderMinutes }` with the times in descending order. Defaults to disabled and an empty list. |
| PATCH /me/serving-reminder-preferences | Active member. Send `{ userId, enabled }` to pause or enable reminders, or `{ userId, reminderMinutes }` to replace the saved times. The user ID must match the signed-in account. Times are unique whole numbers from 5 through 4,320. An empty list removes all times. Enabling with no saved times adds 60 minutes. Returns 200 with the updated preferences. |
| GET /internal/serving-reminders | Scheduler. Requires the server's bearer `CRON_SECRET`. Scans due reminders and returns `{ attempted, accepted }`. Both counts refer to individual devices. |

Both roster publish endpoints attempt push delivery after commit for affected members with active subscriptions, including members removed during a republish. Moving, canceling or restoring a dated service does the same for its published roster. Push delivery filters each event by the member's account preferences before grouping. The response describes the database operation and is independent of push delivery.

The [inbox contract](../../packages/shared/notifications.ts) returns `now` and `items`. Each item has an inbox ID, title, body, read flag, target, visibility time, optional expiry and nullable service date and time. A publication spanning several services returns one row per affected service with the same inbox ID. Group by ID to count unread items and apply read or dismiss actions to all remaining rows in that group. Only due, unexpired, unresolved and undismissed notices are eligible. Individual writes return 404 for an absent, inactive or other recipient’s item. No recipient or arbitrary destination is accepted from the client.

Batched items also carry a `groupTemplate` with a title and body. When a group has multiple visible services, the bell renders that template using the count and date range of the remaining items. A group with one visible service displays that service’s title and body.

A dated occurrence includes its ID, revision, actual and original dates, local start time, timezone, title, status and segments. Recurring references combine the template UUID and original date with `~`. Projected occurrences have revision zero and maintain their reference after materialization. Segment rosters include names and user IDs. An active roster member with a profile photo also has an `avatarUrl` pointing to the authenticated photo endpoint. Availability, frequencies and contact details stay out of these responses. Read and generation ranges can cover up to twelve calendar months.

## Example exchange

POST /schedules/generate for a draft range

```json
{"from":"2027-01-01","to":"2027-01-31","mode":"regenerate","previewOnly":true}
```

Example response

```json
{"wouldCreate":12,"wouldUpdate":2,"skippedPublished":3,"skippedExceptions":0,"shortages":[],"conflicts":[],"previewToken":"<64 hexadecimal characters>","idempotencyKey":"<UUID>"}
```

A preview leaves the database unchanged. A time conflict sets `previewToken` to null. On confirmation, send the same range and mode with `previewOnly: false` and the token in the body. Send the returned UUID in the `Idempotency-Key` header. The response contains `created`, `updated`, `firstDate` and changed occurrence IDs and revisions. A retry with the same actor, key and request returns the original result. The confirmation returns HTTP 409 with `STALE_PREVIEW` when the proposed changes have changed. Request a new preview before saving.

A stale revision on a recurring definition returns HTTP 409, for example

```json
{"code":"STALE_REVISION","message":"Another admin saved changes. Reload before saving.","currentRevision":8}
```
