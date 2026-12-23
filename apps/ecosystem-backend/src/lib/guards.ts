import type { RequestHandler } from 'express';
import type { Prisma } from '../generated/prisma';
import { authenticate } from '../middleware/auth';
import { HttpError } from '../middleware/errorHandler';

const ready: RequestHandler = (_req, res, next) => {
  if (res.locals.user.mustChangePassword) throw new HttpError(403, 'Change your password first');
  next();
};
export const signedIn = [authenticate, ready];
export const has = (u: any, ...roles: string[]) => u.roles.some((r: any) => roles.includes(r.role));
export const need = (u: any, ...roles: string[]) => { if (!has(u, ...roles)) throw new HttpError(403, 'Not allowed'); };
export const staff = (...roles: string[]): RequestHandler => (_req, res, next) => { need(res.locals.user, ...roles); next(); };
export const text = (v: unknown, what: string, max = 300) => {
  const s = String(v ?? '').trim();
  if (!s || s.length > max) throw new HttpError(400, `${what} is required (up to ${max} characters)`);
  return s;
};
export const opt = (v: unknown, max = 1000) => {
  const s = String(v ?? '').trim();
  if (s.length > max) throw new HttpError(400, `Text is too long (up to ${max} characters)`);
  return s || null;
};
export const dateOnly = (v: unknown, what: string) => {
  const s = String(v ?? '').slice(0, 10);
  const d = new Date(`${s}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(+d) || !d.toISOString().startsWith(s)) throw new HttpError(400, `${what} must be a valid date`);
  return d;
};
export const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
export const todayNairobi = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' });
export const inNairobi = (v: unknown, what: string) => {
  const d = new Date(`${String(v ?? '').slice(0, 16)}:00+03:00`);
  if (Number.isNaN(+d)) throw new HttpError(400, `${what} must be a valid date and time`);
  return d;
};
export const phone254 = (v: unknown) => {
  const p = String(v ?? '').replace(/\D/g, '').replace(/^0/, '254').replace(/^(?=[17]\d{8}$)/, '254');
  if (!/^254[17]\d{8}$/.test(p)) throw new HttpError(400, 'Enter a valid Kenyan phone number');
  return p;
};
export const nextSeq = async (db: Prisma.TransactionClient, key: string) =>
  (await db.sequence.upsert({ where: { key }, create: { key, value: 1 }, update: { value: { increment: 1 } } })).value;
export const pad = (n: number, w = 4) => String(n).padStart(w, '0');
export const nice = (s: string) => { const t = s.toLowerCase().replace(/_/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1); };
