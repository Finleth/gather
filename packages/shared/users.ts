import { z } from 'zod';
import { name, username } from './fields';
import { teamSummary } from './teams';
import { preferenceSegment, segmentPreferences, unavailableDates } from './participation';

export const profilePhotoMaxBytes = 4 * 1024 * 1024;
export const profilePhotoUrl = z.string().regex(/^\/api\/people\/[0-9a-f-]{36}\/avatar\/[0-9a-f-]{36}$/);
const optionalAvatar = { avatarUrl: profilePhotoUrl.optional() };
export const profilePhoto = z.strictObject({ avatarUrl: profilePhotoUrl.nullable() });

export const profileUpdate = z.strictObject({
  firstName: name, lastName: name, phone: z.string().trim().max(40), expectedRevision: z.int().positive(),
});
export const adminProfileUpdate = profileUpdate.extend({
  teamIds: z.array(z.uuid()).refine(ids => new Set(ids).size === ids.length).optional(),
  preferences: segmentPreferences.optional(),
  unavailableDates: unavailableDates.optional(),
});
export const accountStatus = z.union([
  z.strictObject({ status: z.enum(['unverified', 'pending', 'declined']) }),
  z.strictObject({
    status: z.literal('active'), revision: z.int().positive(), isAdmin: z.boolean(), id: z.uuid(),
    firstName: name, lastName: name, username: username.nullable(),
    googleLinked: z.boolean(), email: z.email(), phone: z.string().nullable(),
    ...optionalAvatar,
  }),
]);

export const accountAccessUpdate = z.strictObject({
  status: z.enum(['active', 'suspended']), isAdmin: z.boolean(), expectedRevision: z.int().positive(),
});
const directoryIdentity = { id: z.uuid(), firstName: name, lastName: name, isAdmin: z.boolean() };
const teamIds = z.array(z.uuid()).default([]);
const eventBadge = z.strictObject({
  id: z.uuid(), name,
  details: z.strictObject({
    serviceId: z.uuid(), serviceName: name, teamId: z.uuid(),
    time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
    repeatMode: z.enum(['weekday', 'monthly-date']),
    day: z.int().min(0).max(6).nullable(),
    dayOfMonth: z.int().min(1).max(31).nullable(),
    weeksOfMonth: z.array(z.int().min(1).max(5)),
  }).optional(),
});
const eventBadges = z.array(eventBadge).default([]);
export const directoryPerson = z.strictObject({ ...directoryIdentity, status: z.literal('active'), teamIds, eventBadges, ...optionalAvatar });
export const managedAccount = z.strictObject({
  ...directoryIdentity, email: z.email(), status: z.enum(['active', 'suspended']), revision: z.int().positive(),
});
export const managedProfile = managedAccount.extend({
  phone: z.string().nullable(), teamIds, teams: z.array(teamSummary).default([]),
  segments: z.array(preferenceSegment).default([]), preferences: segmentPreferences.default([]),
  unavailableDates: unavailableDates.default([]),
});
export const managedAccounts = z.strictObject({ items: z.array(managedAccount) });
export const managedDirectoryPerson = managedAccount.extend({ teamIds, eventBadges, ...optionalAvatar, unavailableDateCount: z.int().nonnegative().default(0) });
export const peopleDirectory = z.discriminatedUnion('canManageAccess', [
  z.strictObject({ canManageAccess: z.literal(false), items: z.array(directoryPerson), teams: z.array(teamSummary).default([]) }),
  z.strictObject({ canManageAccess: z.literal(true), items: z.array(managedDirectoryPerson), teams: z.array(teamSummary).default([]) }),
]);

export type ProfileUpdate = z.infer<typeof profileUpdate>;
export type AdminProfileUpdate = z.infer<typeof adminProfileUpdate>;
export type AccountStatus = z.infer<typeof accountStatus>;
export type ActiveAccount = Extract<AccountStatus, { status: 'active' }>;
export type AccountAccessUpdate = z.infer<typeof accountAccessUpdate>;
export type ManagedAccount = z.infer<typeof managedAccount>;
export type ManagedProfile = z.infer<typeof managedProfile>;
export type EventBadge = z.infer<typeof eventBadge>;
export type DirectoryPerson = z.infer<typeof directoryPerson>;
export type ManagedDirectoryPerson = z.infer<typeof managedDirectoryPerson>;
