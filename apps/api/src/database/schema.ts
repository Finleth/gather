import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, pgEnum, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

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
  emailVerifiedAt: instant('email_verified_at'),
  passwordHash: text('password_hash'),
  googleSub: text('google_sub').unique(),
  status: accountStatus('status').default('unverified').notNull(),
  isAdmin: boolean('is_admin').default(false).notNull(),
  smsOptIn: boolean('sms_opt_in').default(false).notNull(),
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

export const sessions = pgTable('sessions', {
  id: id(), userId: userId(),
  refreshDigest: text('refresh_digest').unique().notNull(),
  expiresAt: instant('expires_at').notNull(),
  revokedAt: instant('revoked_at'),
  createdAt: createdAt(),
}, t => [index('session_user').on(t.userId)]);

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

export const notifications = pgTable('notifications', {
  id: id(), userId: userId(), kind: text('kind').notNull(),
  relatedEntityId: uuid('related_entity_id').notNull(),
  dedupeKey: text('dedupe_key').unique().notNull(),
  visibleAt: instant('visible_at').defaultNow().notNull(), readAt: instant('read_at'),
});
