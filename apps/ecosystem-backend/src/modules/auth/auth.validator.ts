import { HttpError } from '../../middleware/errorHandler';

export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 64;

// Letters, numbers and only these symbols: ! @ # $ % ^ & * _ - + = . ?
const PASSWORD_BAD = /[^A-Za-z0-9!@#$%^&*_\-+=.?]/;
const EMAIL_RE = /^[a-z0-9](?:[a-z0-9._%+-]{0,62}[a-z0-9])?@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;

/** Blocked because they are used in injection and script attacks (and spaces). */
export const BLOCKED_LIST = "< > ' \" ` ; : , \\ / | ( ) [ ] { } ~ and spaces";

/** Returns the trimmed, lower-case email, or throws 400. */
export function cleanEmail(v: unknown): string {
  if (typeof v !== 'string') throw new HttpError(400, 'Enter a valid email address');
  const e = v.trim().toLowerCase();
  if (e.length > 254 || e.includes('..') || !EMAIL_RE.test(e)) throw new HttpError(400, 'Enter a valid email address');
  return e;
}

/** Sign-in: no valid password can contain a blocked character, so reject it before touching the database. */
export function cleanLoginPassword(v: unknown): string {
  if (typeof v !== 'string' || v.length === 0 || v.length > PASSWORD_MAX) throw new HttpError(400, 'Wrong email or password');
  if (PASSWORD_BAD.test(v)) throw new HttpError(400, `Passwords cannot contain: ${BLOCKED_LIST}`);
  return v;
}

/** Choosing or changing a password. */
export function cleanNewPassword(v: unknown): string {
  if (typeof v !== 'string') throw new HttpError(400, `Use ${PASSWORD_MIN} to ${PASSWORD_MAX} characters`);
  if (PASSWORD_BAD.test(v)) throw new HttpError(400, `Passwords cannot contain: ${BLOCKED_LIST}`);
  if (v.length < PASSWORD_MIN || v.length > PASSWORD_MAX) throw new HttpError(400, `Use ${PASSWORD_MIN} to ${PASSWORD_MAX} characters`);
  return v;
}
