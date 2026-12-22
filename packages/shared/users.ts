import { z } from 'zod';
import { name, username } from './fields';
import { teamSummary } from './teams';

export const profileUpdate = z.strictObject({
  firstName: name, lastName: name, phone: z.string().trim().max(40), expectedRevision: z.int().positive(),
});
export const adminProfileUpdate = profileUpdate.extend({
  teamIds: z.array(z.uuid()).refine(ids => new Set(ids).size === ids.length).optional(),
});
export const accountStatus = z.union([
  z.strictObject({ status: z.enum(['unverified', 'pending', 'declined']) }),
  z.strictObject({
    status: z.literal('active'), revision: z.int().positive(), isAdmin: z.boolean(), id: z.uuid(),
    firstName: name, lastName: name, username: username.nullable(),
    googleLinked: z.boolean(), email: z.email(), phone: z.string().nullable(),
  }),
]);

export const accountAccessUpdate = z.strictObject({
  status: z.enum(['active', 'suspended']), isAdmin: z.boolean(), expectedRevision: z.int().positive(),
});
const directoryIdentity = { id: z.uuid(), firstName: name, lastName: name, isAdmin: z.boolean() };
const teamIds = z.array(z.uuid()).default([]);
export const directoryPerson = z.strictObject({ ...directoryIdentity, status: z.literal('active'), teamIds });
export const managedAccount = z.strictObject({
  ...directoryIdentity, email: z.email(), status: z.enum(['active', 'suspended']), revision: z.int().positive(),
});
export const managedProfile = managedAccount.extend({ phone: z.string().nullable(), teamIds, teams: z.array(teamSummary).default([]) });
export const managedAccounts = z.strictObject({ items: z.array(managedAccount) });
export const managedDirectoryPerson = managedAccount.extend({ teamIds });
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
export type DirectoryPerson = z.infer<typeof directoryPerson>;
export type ManagedDirectoryPerson = z.infer<typeof managedDirectoryPerson>;
