# PostgreSQL and Drizzle design

[Integration plan](README.md) · [API](api.md) · [Scheduling](scheduling.md)

[Migration 0001](../../apps/api/drizzle/0001_identity.sql) implements password identity, sessions, registration links, tokens and singleton settings. It locks the legacy table and halts on populated databases before changing data. Shared email addresses are allowed. Login names are unique under PostgreSQL lower(). The initial admin command locks the settings row and checks for existing users in the same transaction.

Audit entries currently store actor, entity, action and timestamp. Email deliveries store recipient user ID, entity ID, kind, deduplication key, status, attempts and timestamps. Notifications store recipient, source, kind, deduplication key, optional timed content and inbox state. Password reset and verification use separate token purposes and store only digests. Both password changes and recovery invalidate outstanding recovery tokens. Password and profile changes increment the user revision. The additional fields and tables below describe the target model. Use UUID entity keys, timestamptz for instants, date for local calendar days, time without timezone for service wall times, and integer minutes for offsets. Include creation and update timestamps where applicable. Mutable aggregates have an incrementing revision. Child mutations bump the parent revision in the same transaction.

## Identity and membership

| Table | Important columns and constraints |
|---|---|
| workspace_settings | Singleton row, timezone, revision. Default America/Los_Angeles. |
| users | id, username nullable, first_name, last_name, email, phone nullable, email_verified_at, password_hash nullable, google_sub nullable unique, status, is_admin, sms_opt_in default false, revision. Unique index on lower(username) for non-null usernames. Require username and password_hash to be both present or both null. Non-unique email. Require at least one login method for registered accounts. |
| sessions | id, user_id, refresh_digest, expires_at, revoked_at, created_at. Index by user. Rotate atomically on refresh. |
| account_tokens | id, user_id, purpose, digest unique, expires_at, used_at. Consume once. Bind verification to the requested address. |
| registration_links | id, token_digest unique, created_by, created_at, revoked_at. One active link via partial unique index on a constant. Display the secret on rotation only. |
| teams | id, name, short_name, color, description optional, deleted_at, revision. Unique lower(name) among live teams. |
| team_members | team_id, user_id, joined_at. Composite primary key plus reverse index. |
| segment_preferences | user_id, template_segment_id, team_id, frequency_percent between 5 and 150 in increments of 5. Primary key on user and template segment. Presence means opted in. Enforce membership and segment ownership through composite foreign keys. |
| unavailable_dates | user_id, local_date. Composite primary key. Expand inclusive ranges into days. |
| sabbaticals | id, user_id, start_date, end_date nullable inclusive, revision. Validate ordering. Prevent overlapping periods per user. |

Account transitions run from unverified to pending to active or declined. Google signup uses the existing unique `google_sub` field and can start pending with an authoritative verified Google email. Third-party addresses use email verification. Explicit Google linking and password setup increment the member revision and write audit records in the same transaction as the credential change. Google provider tokens and the temporary OAuth flow are not stored in PostgreSQL. An admin may reconsider declined accounts. Suspension is separate from sabbatical. Role and suspension changes use the existing identity schema, lock the singleton settings row and recheck the actor under that lock. Bootstrap exactly once under that lock. Reject any reduction of the active admin count that leaves fewer than two. One admin can promote another. Three can become two. Two cannot become one. Each changed role or status writes an `access.promote`, `access.demote`, `access.suspend` or `access.reactivate` audit entry, with the actor and affected user IDs. Suspension sets `sessions.revoked_at` and consumes unused reset tokens in the same transaction as the revision change. Reactivation does not restore revoked sessions. No additional schema migration is needed.

Administrative profile edits use the existing `users` name and phone columns for active and suspended accounts. They lock the workspace, recheck the acting admin and lock the target row. A save can also replace the person’s memberships and segment preferences in the same transaction. Actual changes increment the user revision once, and contact edits record `profile.admin_update` with the admin as actor and the user as entity. Unchanged values leave the revision and audit log intact. Member and admin profile, access, membership and preferences edits share the user revision to prevent overwrites. Contact details are absent from the audit record. Migration 0004 adds segment preferences to the profile transaction.

[Migration 0014](../../apps/api/drizzle/0014_profile_photos.sql) adds a nullable `users.avatar_version` UUID. Gather derives the photo’s storage key from the user ID and version. Hosted photos use private Vercel Blob, and local photos use the local filesystem. Uploads use a new version, then update the reference under the user row lock. Removal clears the reference under the same lock. After a successful commit, the API deletes the prior photo. Photo changes have an independent version so they can coexist with edits to contact details and preferences.

[Migration 0002](../../apps/api/drizzle/0002_teams.sql) creates `teams` and `team_members` and inserts Music and Hospitality. The defaults have no members. Team names are unique case-insensitively among live teams. Memberships use a composite primary key, and archived teams keep their IDs for future historical references. Membership changes lock the workspace, recheck account access, advance the team and affected user revisions on actual changes and record `team.join`, `team.leave`, `team.add` or `team.remove` audit entries with the team ID and affected user ID in `related_entity_id`. A profile save records each changed team in the audit log. Membership changes do not create email delivery or notification rows. Team creation, edits and deletion are audited. Deletion is blocked by any membership, including a suspended account's membership. Migration 0003 also blocks team deletion while a live recurring segment references it. Dated scheduling also blocks team deletion when an uncanceled upcoming segment references the team.

[Migration 0004](../../apps/api/drizzle/0004_segment_preferences.sql) adds `segment_preferences`. Initially no member has any opted-in segments. The composite membership foreign key cascades deletes so a member rejoining a team starts with an empty selection. The segment/team foreign key prevents opting into a segment under the wrong team. Writers lock the workspace, validate against live memberships and templates, and advance the user revision on actual preference changes. A preference replacement records `participation.update` with the actor and subject. Deleting a recurring segment or service, or moving a segment to another team, clears affected preferences before changing the template. Changing a segment to all-available resets opted-in frequencies to 100. These template changes advance affected user revisions and record `participation.template_reset`.

[Migration 0005](../../apps/api/drizzle/0005_unavailable_dates.sql) adds `unavailable_dates` with one PostgreSQL `date` per user and day. Existing accounts start with an empty list. Replacing dates uses the existing workspace and user row locks and shares the account revision with profile, membership and preference edits. Actual changes record `availability.update` with the actor and subject in the same transaction. Membership changes leave whole-day availability intact.

## Templates and dated records

| Table | Important columns and constraints |
|---|---|
| service_templates | id, name, local_start_time, recurrence_kind, weekday, weeks_of_month, month_day, deleted_at, revision. Validate mutually exclusive weekday and monthly-date forms. |
| segment_templates | id, service_template_id, team_id, name, start_offset_min, duration_min, weeks_of_month, staffing_mode, target_count nullable, deleted_at. Unique (id, team_id) for preferences. |
| occurrences | id, service_template_id nullable, original_date nullable, local_date, local_start_time, start_at, timezone, name, canceled_at nullable, source_revision, manually_edited, revision. Unique (service_template_id, original_date). Both key fields null for one-offs. Index actual dates and status. |
| occurrence_segments | id, occurrence_id, template_segment_id nullable, team_id, name, start_offset_min, end_offset_min, start_at, end_at, staffing_mode, target_count nullable, canceled_at nullable, manually_edited. Unique (occurrence_id, template_segment_id) for recurring children. Multiple null sources allow date-specific additions. |
| rosters | id, occurrence_id, status, created_at, published_at nullable. One draft and one published roster per occurrence. Superseded and discarded versions remain in history. |
| assignments | id, occurrence_id, roster_id, occurrence_segment_id, user_id, source, assigned_by, created_at, removed_at, removal_reason. A unique index protects active rows for each roster, segment and user. Composite foreign keys ensure the roster and segment belong to the same occurrence. |
| withdrawals | occurrence_segment_id, user_id, withdrawn_at. Unique per segment and user. Persist the automatic assignment exclusion even when rebuilding draft assignments. |
| schedule_generation_requests | actor_id, key, fingerprint, result, created_at. The actor and key form the primary key. Stores confirmation results for safe retries. |

[Migration 0003](../../apps/api/drizzle/0003_services.sql) creates recurring service and segment templates with UUIDs and seeds a Sunday morning service at 11:00 AM with nine Music and Hospitality segments. Existing live teams are matched by name or short name, and a missing seed team is created. The templates store wall-clock service time, signed segment start offsets, selected weeks and staffing. Segment writes and service edits advance the parent revision and record audit entries under the workspace lock. Deletion marks templates deleted, including segments when a service is deleted. The editor currently supports times on the service day; an edit to the service start must keep its segments within that day.

[Migration 0006](../../apps/api/drizzle/0006_dated_scheduling.sql) adds segment durations with a five-minute default and creates the dated scheduling tables. Generation sets the end offset from the template duration and saves both wall-clock fields and resolved instants. Confirmation locks the workspace and checks the preview again before writing instances, assignments, occurrence revisions, audit entries and the idempotency record in one transaction. Roster updates keep existing assignment IDs when the source and assignee match. When a roster entry is removed, the row records the time and generation mode.

For dated scheduling, validate end offset greater than start offset. Allow negative and next-day offsets. A count segment has a positive target, all-available has a null target. Derive vacancies from active counts. Do not cap volunteers at the target. Derive service rosters from segments. Preserve removed assignment history.

[Migration 0007](../../apps/api/drizzle/0007_occurrence_rosters.sql) moves existing draft and published assignments into rosters while retaining assignment IDs and removal history. It moves cancellation state to the occurrence. A canceled occurrence holds its recurrence key and can retain published and draft rosters in storage. Members see a cancellation with an empty roster. Saving a draft uses the working roster or copies the published roster. Publishing supersedes the previous published roster in the same transaction. Recurring service and segment snapshots preserve names, timing, staffing and team references after materialization.

[Migration 0008](../../apps/api/drizzle/0008_linked_assignments.sql) adds nullable `segment_templates.assignment_link` with ordered source template IDs and nullable `assignments.commitment_segment_id` referencing the root template segment for automatically linked assignments. Roster copies keep this reference. The migration configures the links when it finds one matching Sunday morning service with the four single-person segments named Hymns 1–3, Closing hymn, Communion and Postlude. Once configured, links continue to work after a rename.

[Migration 0012](../../apps/api/drizzle/0012_segment_print_names.sql) adds nullable `segment_templates.print_name`. Published occurrences use the current print name from their source segment as the printed column heading. With no print name, the heading uses the saved occurrence segment name.

[Migration 0013](../../apps/api/drizzle/0013_service_notes.sql) adds `service_note_revisions` with a composite key on the occurrence ID and note revision, plus the text, author ID and update timestamp. An empty latest revision represents a cleared note. The transaction checks the expected note revision and updates the occurrence's `has_notes` flag for schedule lists. Roster revisions are independent. The migration seeds the `service.notes` inbox template. One notice per recipient and occurrence is refreshed on subsequent notified edits.

## Delivery and history

[Migration 0009](../../apps/api/drizzle/0009_notification_inbox.sql) adds optional plain-text message content in JSON, an expiry instant, a dismissal instant and a publication batch ID. A timed message requires content and an expiry after visibility. Legacy welcome notices default to 168 hours from visibility. Requests use the applicant’s pending status and the viewer’s current admin role. Schedule notices derive expiry from the dated service and its segments at query time. A newer due schedule change supersedes older rows for the same recipient and occurrence even after dismissal. Batch actions always scope by recipient. The user, related entity and visibility index supports these lookups. Expiration requires no background job.

[Migration 0010](../../apps/api/drizzle/0010_group_legacy_publications.sql) groups older publication notices by recipient, exact transaction timestamp and exact roster publication timestamp. It matches each notice to the published roster version through its deduplication key. It preserves read and dismissal state and labels a notice for someone whose assignment was removed as an assignment change.

[Migration 0011](../../apps/api/drizzle/0011_notification_templates.sql) seeds the default in-app notification titles and bodies. System notices use the current template for their kind when the inbox loads, so editing a template also changes existing visible notices. Timed `message` notices use the title and body saved in `notifications.content`. The `schedule.batch` template supplies the copy for a group with multiple visible services.

Templates are plain text. Supported placeholders can appear in either field.

| Template kind | Placeholders |
|---|---|
| `pending` | `{firstName}`, `{lastName}` |
| `active` | None |
| Individual schedule notices | `{serviceName}` |
| `schedule.batch` | `{serviceCount}`, `{dateRange}` |

| Table | Important columns and constraints |
|---|---|
| serving_reminder_preferences | user_id, minutes_before, created_at. Stores one row per saved time. The primary key is the user and time, and a check allows 5 to 4,320 minutes. A null `users.serving_reminders_enabled_at` pauses delivery while retaining saved times. |
| serving_reminder_deliveries | subscription_id, user_id, occurrence_id, starts_at, minutes_before, attempted_at. A primary key on the first five fields ensures one attempt per device, account, service, start instant and interval. |
| notifications | id, user_id, kind, related_entity_id, content, dedupe_key unique, visible_at, expires_at, read_at, dismissed_at, batch_id. |
| push_subscriptions | id, session_id, unique endpoint, browser public key, authentication secret and device label. Session revocation or expiration makes a subscription ineligible. A 404 or 410 response from the push provider removes it. |
| push_alert_opt_outs | user_id, kind. One row per disabled push type and member. The primary key is the pair, and a check limits the kind to supported alerts. |
| notification_templates | kind primary key, title, body. |
| email_deliveries | id, recipient_user_id, kind, entity_id, dedupe_key unique, status, attempts, last_error_code, sent_at. Regenerate expiring links on explicit resend. Keep plaintext secrets out of the ledger. |
| audit_log | id, occurred_at, actor_id nullable for system actions, action, entity_type, entity_id, operation_id, minimal change details. Append in the same transaction. No passwords, tokens, raw contact data or full request bodies. Index entity history and actor by time. |
| mutation_receipts | actor_id, operation_key, request_digest, result_reference, expires_at. Unique by actor and operation key to deduplicate retryable commands. |

Schedule push uses the inbox rows staged by the transaction. A range uses the existing batch ID. A single-service publication selects rows by the new roster ID in their deduplication keys. A move, cancellation or restoration selects rows by service, revision and event. A service-note save identifies the updated inbox rows by the service and notification time and checks that the note revision is still current. Repeated notified saves reuse each recipient's inbox row and push tag. Push uses the same templates as the inbox at send time. Later template edits leave already delivered alerts intact. Push runs after commit and stores no separate delivery queue in this release.

[Migration 0016](../../apps/api/drizzle/0016_push_alert_opt_outs.sql) creates the opt-out table empty, so all push types start enabled for every account. Delivery excludes matching member and kind pairs before calculating the push summary and destination. Existing bell rows and device subscriptions are independent of these choices.

[Migration 0017](../../apps/api/drizzle/0017_serving_reminders.sql) creates the reminder selections and delivery claims. [Migration 0018](../../apps/api/drizzle/0018_customizable_serving_reminders.sql) allows custom times and adds the account's last enable time. The scheduler checks that the account and selected time were active when the reminder became due. It claims deliveries before contacting the push provider. The start instant in the key lets a rescheduled service qualify for a reminder at its new time.

Record administrative access changes, invitation rotation, membership, preferences, schedule edits, overrides, generation, publication, cancellations and self-service assignment actions. Record who acted on whose behalf. Keep audit history internal. No audit UI in this release.

Each new segment signup writes a `participation.opt_in` audit entry with the member as `entity_id` and the recurring segment as `related_entity_id`. Changing frequency alone retains the original signup time. Auto-assign uses the latest entry for each active preference to exclude earlier dates from rotation credit. Older preferences fall back to the team join date.

## Migration sequence

1. Preserve [0000_users.sql](../../apps/api/drizzle/0000_users.sql). Extend [schema.ts](../../apps/api/src/database/schema.ts) and generate follow-up Drizzle migrations with reviewed SQL and metadata. Drop users_email_unique and add the username index.
2. Add new identity fields in a compatible stage. Check for existing rows before enforcing required fields. For a populated database, explicitly map verified owners, names and any password sign-in usernames or halt for reconciliation. Never invent credentials, infer identities from shared email or grant access to preview users. Retire the legacy name column after backfill and code cutover.
3. Introduce sessions, settings, registration links, tokens, delivery and audit tables with the account flow. Add the remaining tables with their feature milestones. Test migrations on empty and populated disposable databases. Back up before production changes and rehearse restoration. Keep committed migrations compatible with the live application until the [production migration check](hosting.md#automatic-production-migrations) passes and Vercel promotes the release.
4. For concurrent scheduling writes, start with a short transaction serialized on the workspace row at this scale. Recheck revisions, availability and actual assignments under lock, then commit changes, notifications and audit together. Keep provider calls outside locks. Benchmark lock duration before shipping.
