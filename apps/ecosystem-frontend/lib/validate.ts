// Sign-in input rules. The API enforces the same rules (auth.validator.ts); keep the two in step.

export const EMAIL_MAX = 254;
export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 64;

/** Letters, numbers and only these symbols are allowed in a password. */
export const PASSWORD_SYMBOLS = '! @ # $ % ^ & * _ - + = . ?';
/** Blocked because they are used in injection and script attacks (and spaces). */
export const PASSWORD_BLOCKED = "< > ' \" ` ; : , \\ / | ( ) [ ] { } ~ and spaces";

const EMAIL_RE = /^[a-z0-9](?:[a-z0-9._%+-]{0,62}[a-z0-9])?@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;
const PW_BAD_ONE = /[^A-Za-z0-9!@#$%^&*_\-+=.?]/;
const PW_BAD_ALL = /[^A-Za-z0-9!@#$%^&*_\-+=.?]/g;
const EMAIL_BAD_ALL = /[^A-Za-z0-9@._%+-]/g;

export const isEmail = (v: string) => v.length <= EMAIL_MAX && !v.includes('..') && EMAIL_RE.test(v.toLowerCase());
export const stripEmail = (v: string) => v.replace(EMAIL_BAD_ALL, '');
export const stripPassword = (v: string) => v.replace(PW_BAD_ALL, '');
export const passwordHasBlocked = (v: string) => PW_BAD_ONE.test(v);

/** A message for a bad new password, or an empty string when it is fine. */
export function newPasswordProblem(v: string): string {
  if (passwordHasBlocked(v)) return `Passwords cannot contain: ${PASSWORD_BLOCKED}`;
  if (v.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters`;
  if (v.length > PASSWORD_MAX) return `Use at most ${PASSWORD_MAX} characters`;
  return '';
}
