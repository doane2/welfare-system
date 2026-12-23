import { createHmac, timingSafeEqual } from 'crypto';
import { env } from '../config/env';

const mac = (kind: string, ref: string) => createHmac('sha256', env.jwtSecret).update(`verify:${kind}:${ref}`).digest('hex').slice(0, 16);
/** R receipt, L transfer letter, C certificate. The signature stops anyone inventing a number that looks real. */
export const makeToken = (kind: 'R' | 'L' | 'C', ref: string) => `${kind}.${encodeURIComponent(ref)}.${mac(kind, ref)}`;
export function readToken(token: string): { kind: string; ref: string } | null {
  try {
    const [kind, ref, sig] = token.split('.');
    if (!kind || !ref || !sig) return null;
    const r = decodeURIComponent(ref);
    const a = Buffer.from(sig), b = Buffer.from(mac(kind, r));
    return a.length === b.length && timingSafeEqual(a, b) ? { kind, ref: r } : null;
  } catch { return null; }
}
export const verifyUrl = (codeOrToken: string) => `${env.origin.replace(/\/+$/, '')}/verify/${codeOrToken}`;
