import { z } from 'zod';
import { name } from './fields';

const teamFields = {
  name,
  shortName: z.string().trim().min(1).max(40),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
};

export const teamSummary = z.strictObject({ id: z.uuid(), ...teamFields });
export const teamCreate = z.strictObject({ ...teamFields, description: z.string().trim().max(500) });
export const teamRevision = z.int().positive();
export const teamUpdate = teamCreate.extend({ expectedRevision: teamRevision });
export const teamView = teamSummary.extend({
  description: z.string().nullable(), revision: teamRevision, memberCount: z.int().nonnegative(), joined: z.boolean(),
});
export const teamsList = z.strictObject({ items: z.array(teamView) });
export const teamMember = z.strictObject({
  id: z.uuid(), firstName: name, lastName: name, isAdmin: z.boolean(), status: z.enum(['active', 'suspended']),
});
export const teamDetails = teamView.extend({ members: z.array(teamMember) });
export const confirmedMembershipChange = z.strictObject({ confirmed: z.literal(true) });
export const joinMembership = z.strictObject({});

export type TeamSummary = z.infer<typeof teamSummary>;
export type TeamCreate = z.infer<typeof teamCreate>;
export type TeamUpdate = z.infer<typeof teamUpdate>;
export type TeamView = z.infer<typeof teamView>;
export type TeamDetails = z.infer<typeof teamDetails>;
