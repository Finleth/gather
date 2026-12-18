import { randomBytes, createHash } from 'node:crypto';

export const secretToken = () => randomBytes(32).toString('base64url');
export const digest = (token: string) => createHash('sha256').update(token).digest('hex');
