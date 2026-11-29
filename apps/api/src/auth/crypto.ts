import { createHash, createHmac, randomBytes } from 'node:crypto';

/** 256-bit URL-safe random token. Only its hash is ever stored. */
export const randomToken = (): string => randomBytes(32).toString('base64url');

export const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');

/** Keyed hash for low-sensitivity identifiers such as client IPs (not reversible without the key). */
export const keyedHash = (value: string, key: string): string => createHmac('sha256', key).update(value).digest('hex');
