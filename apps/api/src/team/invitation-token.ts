import { createHash, randomBytes } from 'node:crypto';

export const INVITATION_TTL_MS = 7 * 24 * 3600 * 1000;

/** Seul le hash est stocké : une fuite de la base ne permet de rejoindre aucune équipe. */
export const hashInvitationToken = (token: string) => createHash('sha256').update(token).digest('hex');
export const newInvitationToken = () => randomBytes(32).toString('base64url');
export const invitationUrl = (token: string) => `${process.env.WEB_URL ?? 'http://localhost:3000'}/invitation/${token}`;
