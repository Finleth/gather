import { sql } from 'drizzle-orm';
import { boolean, check, date, foreignKey, index, integer, jsonb, pgEnum, pgTable, primaryKey, text, time, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { defaultSegmentDuration, maxReminderMinutes, minReminderMinutes, pushAlertKinds, type AssignmentLink, type PushAlertKind, type ScheduleGenerationSaved } from '@gather/shared';

const id = () => uuid('id').defaultRandom().primaryKey();
const instant = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => instant('created_at').defaultNow().notNull();
const revision = () => integer('revision').default(1).notNull();

export const settings = pgTable('workspace_settings', {
  singleton: boolean('singleton').primaryKey().default(true),
  timezone: text('timezone').default('America/Los_Angeles').notNull(),
  revision: revision(),
}, table => [check('one_workspace', sql`${table.singleton}`)]);

export const accountStatus = pgEnum('account_status', ['unverified', 'pending', 'active', 'declined', 'suspended']);
export const users = pgTable('users', {
  id: id(),
  username: text('username'),
  firstName: text('first_name').notNull(),
  lastName: text('last_name').notNull(),
  email: text('email').notNull(),
  phone: text('phone'),
  avatarVersion: uuid('avatar_version'),
  emailVerifiedAt: instant('email_verified_at'),
  passwordHash: text('password_hash'),
  googleSub: text('google_sub').unique(),
  status: accountStatus('status').default('unverified').notNull(),
  isAdmin: boolean('is_admin').default(false).notNull(),
  smsOptIn: boolean('sms_opt_in').default(false).notNull(),
  servingRemindersEnabledAt: instant('serving_reminders_enabled_at'),
  revision: revision(),
  createdAt: createdAt(),
}, t => [
  uniqueIndex('users_username_unique').on(sql`lower(${t.username})`).where(sql`${t.username} is not null`),
  check('paired_password', sql`(${t.username} is null) = (${t.passwordHash} is null)`),
  check('login_method', sql`${t.username} is not null or ${t.googleSub} is not null`),
  check('verified_status', sql`(${t.status} = 'unverified') = (${t.emailVerifiedAt} is null)`),
]);

const userId = () => uuid('user_id').references(() => users.id).notNull();
export const teams = pgTable('teams', {
  id: id(), name: text('name').notNull(), shortName: text('short_name').notNull(), color: text('color').notNull(),
  description: text('description'), deletedAt: instant('deleted_at'), revision: revision(), createdAt: createdAt(),
}, t => [uniqueIndex('teams_live_name_unique').on(sql`lower(${t.name})`).where(sql`${t.deletedAt} is null`)]);

export const teamMembers = pgTable('team_members', {
  teamId: uuid('team_id').notNull().references(() => teams.id), userId: userId(), joinedAt: instant('joined_at').defaultNow().notNull(),
}, t => [primaryKey({ columns: [t.teamId, t.userId] }), index('team_members_user').on(t.userId)]);

export const serviceTemplates = pgTable('service_templates', {
  id: id(), name: text('name').notNull(), time: time('local_start_time').notNull(),
  repeatMode: text('recurrence_kind', { enum: ['weekday', 'monthly-date'] }).notNull(),
  day: integer('weekday'), weeksOfMonth: integer('weeks_of_month').array().notNull(), dayOfMonth: integer('month_day'),
  deletedAt: instant('deleted_at'), revision: revision(), createdAt: createdAt(),
}, t => [check('service_recurrence', sql`(
  ${t.repeatMode} = 'weekday' and ${t.day} is not null and ${t.day} between 0 and 6
  and cardinality(${t.weeksOfMonth}) between 1 and 5 and ${t.weeksOfMonth} <@ ARRAY[1,2,3,4,5]
  and ${t.dayOfMonth} is null
) or (
  ${t.repeatMode} = 'monthly-date' and ${t.day} is null and cardinality(${t.weeksOfMonth}) = 0
  and ${t.dayOfMonth} is not null and ${t.dayOfMonth} between 1 and 31
)`)]);

export const segmentTemplates = pgTable('segment_templates', {
  id: id(), serviceId: uuid('service_template_id').notNull().references(() => serviceTemplates.id),
  teamId: uuid('team_id').notNull().references(() => teams.id), name: text('name').notNull(),
  printName: text('print_name'),
  startOffsetMinutes: integer('start_offset_min').notNull(), weeksOfMonth: integer('weeks_of_month').array().notNull(),
  durationMinutes: integer('duration_min').default(defaultSegmentDuration).notNull(),
  assignmentLink: jsonb('assignment_link').$type<AssignmentLink>(),
  staffingMode: text('staffing_mode', { enum: ['count', 'all'] }).notNull(), targetCount: integer('target_count'),
  deletedAt: instant('deleted_at'), createdAt: createdAt(),
}, t => [
  index('segment_service').on(t.serviceId), index('segment_team').on(t.teamId),
  uniqueIndex('segment_team_identity').on(t.id, t.teamId),
  check('segment_offset', sql`${t.startOffsetMinutes} between -1439 and 1439`),
  check('segment_duration', sql`${t.durationMinutes} between 1 and 1440`),
  check('segment_weeks', sql`cardinality(${t.weeksOfMonth}) between 1 and 5 and ${t.weeksOfMonth} <@ ARRAY[1,2,3,4,5]`),
  check('segment_staffing', sql`(${t.staffingMode} = 'count' and ${t.targetCount} is not null and ${t.targetCount} > 0)
    or (${t.staffingMode} = 'all' and ${t.targetCount} is null)`),
]);

export const segmentPreferences = pgTable('segment_preferences', {
  userId: userId(), segmentId: uuid('template_segment_id').notNull(), teamId: uuid('team_id').notNull(),
  frequencyPercent: integer('frequency_percent').notNull(),
}, t => [
  primaryKey({ columns: [t.userId, t.segmentId] }),
  foreignKey({ name: 'preference_membership_fk', columns: [t.teamId, t.userId], foreignColumns: [teamMembers.teamId, teamMembers.userId] }).onDelete('cascade'),
  foreignKey({ name: 'preference_template_team_fk', columns: [t.segmentId, t.teamId], foreignColumns: [segmentTemplates.id, segmentTemplates.teamId] }),
  index('preference_segment').on(t.segmentId), index('preference_membership').on(t.teamId, t.userId),
  check('preference_frequency', sql`${t.frequencyPercent} between 5 and 150 and ${t.frequencyPercent} % 5 = 0`),
]);

export const unavailableDates = pgTable('unavailable_dates', {
  userId: userId(), localDate: date('local_date').notNull(),
}, t => [primaryKey({ columns: [t.userId, t.localDate] })]);

export const occurrences = pgTable('occurrences', {
  id: id(),
  templateId: uuid('service_template_id').references(() => serviceTemplates.id),
  originalDate: date('original_date'),
  date: date('local_date').notNull(), time: time('local_start_time').notNull(),
  startAt: instant('start_at'), timezone: text('timezone').notNull(), name: text('name').notNull(),
  canceledAt: instant('canceled_at'), sourceRevision: integer('source_revision'),
  hasNotes: boolean('has_notes').default(false).notNull(),
  manuallyEdited: boolean('manually_edited').default(false).notNull(), revision: revision(),
}, t => [
  uniqueIndex('occurrence_original_key').on(t.templateId, t.originalDate),
  index('occurrence_date').on(t.date),
  check('occurrence_original_pair', sql`(${t.templateId} is null) = (${t.originalDate} is null)`),
]);

export const serviceNoteRevisions = pgTable('service_note_revisions', {
  occurrenceId: uuid('occurrence_id').notNull().references(() => occurrences.id),
  revision: integer('revision').notNull(),
  text: text('text').notNull(),
  authorId: uuid('author_id').notNull().references(() => users.id),
  updatedAt: instant('updated_at').defaultNow().notNull(),
}, t => [
  primaryKey({ columns: [t.occurrenceId, t.revision] }),
  check('service_note_revision_positive', sql`${t.revision} > 0`),
  check('service_note_text_length', sql`length(${t.text}) <= 4000`),
]);

export const occurrenceSegments = pgTable('occurrence_segments', {
  id: id(), occurrenceId: uuid('occurrence_id').notNull().references(() => occurrences.id),
  templateSegmentId: uuid('template_segment_id').references(() => segmentTemplates.id),
  teamId: uuid('team_id').notNull().references(() => teams.id), name: text('name').notNull(),
  startOffsetMinutes: integer('start_offset_min').notNull(), endOffsetMinutes: integer('end_offset_min').notNull(),
  startAt: instant('start_at'), endAt: instant('end_at'),
  staffingMode: text('staffing_mode', { enum: ['count', 'all'] }).notNull(), targetCount: integer('target_count'),
  canceledAt: instant('canceled_at'), manuallyEdited: boolean('manually_edited').default(false).notNull(),
}, t => [
  uniqueIndex('dated_segment_original_key').on(t.occurrenceId, t.templateSegmentId),
  uniqueIndex('dated_segment_occurrence_identity').on(t.occurrenceId, t.id),
  index('dated_segment_team').on(t.teamId),
  check('dated_segment_offsets', sql`${t.startOffsetMinutes} between -1439 and 1439
    and ${t.endOffsetMinutes} - ${t.startOffsetMinutes} between 1 and 1440`),
  check('dated_segment_instants', sql`(${t.startAt} is null and ${t.endAt} is null)
    or (${t.startAt} is not null and ${t.endAt} is not null and ${t.endAt} > ${t.startAt})`),
  check('dated_segment_staffing', sql`(${t.staffingMode} = 'count' and ${t.targetCount} is not null and ${t.targetCount} > 0)
    or (${t.staffingMode} = 'all' and ${t.targetCount} is null)`),
]);

export const rosters = pgTable('rosters', {
  id: id(), occurrenceId: uuid('occurrence_id').notNull().references(() => occurrences.id),
  status: text('status', { enum: ['draft', 'published', 'superseded', 'discarded'] }).notNull(),
  createdAt: createdAt(), publishedAt: instant('published_at'),
}, t => [
  uniqueIndex('roster_occurrence_identity').on(t.occurrenceId, t.id),
  uniqueIndex('roster_current_state').on(t.occurrenceId, t.status).where(sql`${t.status} in ('draft', 'published')`),
  check('roster_state', sql`(${t.status} in ('draft', 'discarded') and ${t.publishedAt} is null)
    or (${t.status} in ('published', 'superseded') and ${t.publishedAt} is not null)`),
]);

export const assignments = pgTable('assignments', {
  id: id(), segmentId: uuid('occurrence_segment_id').notNull(),
  occurrenceId: uuid('occurrence_id').notNull(), rosterId: uuid('roster_id').notNull(),
  userId: userId(), source: text('source', { enum: ['automatic', 'manual', 'volunteer'] }).notNull(),
  commitmentSegmentId: uuid('commitment_segment_id').references(() => segmentTemplates.id),
  assignedBy: uuid('assigned_by').references(() => users.id), createdAt: createdAt(),
  removedAt: instant('removed_at'), removalReason: text('removal_reason'),
}, t => [
  foreignKey({ name: 'assignment_roster_occurrence_fk', columns: [t.occurrenceId, t.rosterId], foreignColumns: [rosters.occurrenceId, rosters.id] }),
  foreignKey({ name: 'assignment_segment_occurrence_fk', columns: [t.occurrenceId, t.segmentId], foreignColumns: [occurrenceSegments.occurrenceId, occurrenceSegments.id] }),
  uniqueIndex('active_assignment_roster_segment_user').on(t.rosterId, t.segmentId, t.userId).where(sql`${t.removedAt} is null`),
  index('active_assignment_user').on(t.userId).where(sql`${t.removedAt} is null`),
  check('assignment_source', sql`${t.source} in ('automatic', 'manual', 'volunteer')`),
]);

export const withdrawals = pgTable('withdrawals', {
  segmentId: uuid('occurrence_segment_id').notNull().references(() => occurrenceSegments.id),
  userId: userId(), withdrawnAt: instant('withdrawn_at').defaultNow().notNull(),
}, t => [primaryKey({ columns: [t.segmentId, t.userId] })]);

export const scheduleGenerationRequests = pgTable('schedule_generation_requests', {
  actorId: uuid('actor_id').notNull().references(() => users.id),
  key: uuid('key').notNull(), fingerprint: text('fingerprint').notNull(),
  result: jsonb('result').$type<ScheduleGenerationSaved>().notNull(), createdAt: createdAt(),
}, t => [primaryKey({ columns: [t.actorId, t.key] })]);

export const sessions = pgTable('sessions', {
  id: id(), userId: userId(),
  refreshDigest: text('refresh_digest').unique().notNull(),
  expiresAt: instant('expires_at').notNull(),
  revokedAt: instant('revoked_at'),
  createdAt: createdAt(),
}, t => [index('session_user').on(t.userId)]);

export const pushSubscriptions = pgTable('push_subscriptions', {
  id: id(),
  sessionId: uuid('session_id').notNull().references(() => sessions.id, { onDelete: 'cascade' }),
  endpoint: text('endpoint').notNull().unique(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  label: text('label').notNull(),
}, t => [index('push_subscriptions_session').on(t.sessionId)]);

export const pushAlertOptOuts = pgTable('push_alert_opt_outs', {
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  kind: text('kind').$type<PushAlertKind>().notNull(),
}, t => [
  primaryKey({ columns: [t.userId, t.kind] }),
  check('push_alert_opt_out_kind', sql`${t.kind} in (${sql.raw(pushAlertKinds.map(kind => `'${kind}'`).join(', '))})`),
]);

export const servingReminderPreferences = pgTable('serving_reminder_preferences', {
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  minutesBefore: integer('minutes_before').notNull(),
  createdAt: createdAt(),
}, t => [
  primaryKey({ columns: [t.userId, t.minutesBefore] }),
  check('serving_reminder_interval', sql`${t.minutesBefore} between ${sql.raw(String(minReminderMinutes))} and ${sql.raw(String(maxReminderMinutes))}`),
]);

export const servingReminderDeliveries = pgTable('serving_reminder_deliveries', {
  subscriptionId: uuid('subscription_id').notNull().references(() => pushSubscriptions.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  occurrenceId: uuid('occurrence_id').notNull().references(() => occurrences.id, { onDelete: 'cascade' }),
  startsAt: instant('starts_at').notNull(),
  minutesBefore: integer('minutes_before').notNull(),
  attemptedAt: instant('attempted_at').defaultNow().notNull(),
}, t => [primaryKey({ columns: [t.subscriptionId, t.userId, t.occurrenceId, t.startsAt, t.minutesBefore],
  name: 'serving_reminder_delivery_pk' })]);

export const registrationLinks = pgTable('registration_links', {
  id: id(), tokenDigest: text('token_digest').unique().notNull(),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  createdAt: createdAt(), revokedAt: instant('revoked_at'),
}, t => [uniqueIndex('one_active_link').on(sql`(true)`).where(sql`${t.revokedAt} is null`)]);

export const accountTokens = pgTable('account_tokens', {
  id: id(), userId: userId(),
  purpose: text('purpose').notNull(), email: text('email').notNull(),
  digest: text('digest').unique().notNull(),
  expiresAt: instant('expires_at').notNull(), usedAt: instant('used_at'),
}, t => [index('token_owner').on(t.userId, t.purpose)]);

export const auditLog = pgTable('audit_log', {
  id: id(), occurredAt: instant('occurred_at').defaultNow().notNull(),
  actorId: uuid('actor_id').references(() => users.id),
  action: text('action').notNull(), entityType: text('entity_type').notNull(),
  entityId: uuid('entity_id').notNull(),
  relatedEntityId: uuid('related_entity_id'),
}, t => [index('audit_entity').on(t.entityId, t.occurredAt)]);

export const emailDeliveries = pgTable('email_deliveries', {
  id: id(), userId: userId(), kind: text('kind').notNull(),
  entityId: uuid('entity_id').notNull(), dedupeKey: text('dedupe_key').unique().notNull(),
  status: text('status').default('pending').notNull(),
  attempts: integer('attempts').default(0).notNull(), sentAt: instant('sent_at'),
  createdAt: createdAt(),
});

export const notificationTemplates = pgTable('notification_templates', {
  kind: text('kind').primaryKey(),
  title: text('title').notNull(),
  body: text('body').notNull(),
});

export const notifications = pgTable('notifications', {
  id: id(), userId: userId(), kind: text('kind').notNull(),
  relatedEntityId: uuid('related_entity_id').notNull(),
  dedupeKey: text('dedupe_key').unique().notNull(),
  visibleAt: instant('visible_at').defaultNow().notNull(), readAt: instant('read_at'),
  content: jsonb('content').$type<{ title: string; body: string }>(),
  expiresAt: instant('expires_at'), dismissedAt: instant('dismissed_at'), batchId: uuid('batch_id'),
}, t => [
  check('notifications_window', sql`${t.expiresAt} is null or ${t.expiresAt} > ${t.visibleAt}`),
  check('notifications_message', sql`${t.kind} <> 'message' or (${t.content} is not null and ${t.expiresAt} is not null)`),
  index('notifications_recipient_entity').on(t.userId, t.relatedEntityId, t.visibleAt),
]);
