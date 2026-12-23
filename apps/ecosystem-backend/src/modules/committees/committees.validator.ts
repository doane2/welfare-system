import { HttpError } from '../../middleware/errorHandler';

export const TYPES = ['CHURCH_BOARD', 'EXECUTIVE', 'DEPARTMENTAL', 'OTHER'] as const;
export const POSITIONS = ['CHAIRPERSON', 'VICE_CHAIRPERSON', 'SECRETARY', 'TREASURER', 'MEMBER'] as const;
export const SINGLE_SEATS: string[] = ['CHAIRPERSON', 'VICE_CHAIRPERSON', 'SECRETARY'];

export function str(v: unknown, what: string, max = 200): string {
  const s = String(v ?? '').trim();
  if (!s || s.length > max) throw new HttpError(400, `${what} is required (up to ${max} characters)`);
  return s;
}

export function opt(v: unknown, max = 2000): string | null {
  const s = String(v ?? '').trim();
  if (s.length > max) throw new HttpError(400, `Text is too long (up to ${max} characters)`);
  return s || null;
}

/** A calendar day in Nairobi time. Blank gives null. */
export function day(v: unknown, what: string): Date | null {
  if (v === undefined || v === null || v === '') return null;
  const d = new Date(`${String(v).slice(0, 10)}T00:00:00+03:00`);
  if (Number.isNaN(d.getTime())) throw new HttpError(400, `${what} is not a valid date`);
  return d;
}

export function pick<T extends string>(v: unknown, list: readonly T[], what: string): T {
  const found = list.find((x) => x === v);
  if (!found) throw new HttpError(400, `Choose a valid ${what.toLowerCase()}`);
  return found;
}

export function quorum(v: unknown): number | null {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 500) throw new HttpError(400, 'Quorum must be a whole number from 1 to 500');
  return n;
}

export function termMonths(v: unknown): number {
  if (v === undefined || v === null || v === '') return 12;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 60) throw new HttpError(400, 'Term length is 1 to 60 months');
  return n;
}
