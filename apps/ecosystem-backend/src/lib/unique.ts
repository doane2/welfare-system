import type { Prisma } from '../generated/prisma';
import { prisma } from './prisma';
import { HttpError } from '../middleware/errorHandler';

/** "  Jane   O'Brien-Wanjiru " and "jane obrien wanjiru" are the same name. */
export const nameKey = (s: string) =>
  s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim();

export type Conflict = { field: 'phone' | 'email' | 'name'; id: string; membershipNo: string; fullName: string };
type Input = { fullName?: string | null; phone?: string | null; email?: string | null };
const LABEL = { phone: 'phone number', email: 'email address', name: 'full name' } as const;

/** Phone, email and full name must each belong to one member only, whatever that member's status. */
export async function findConflicts(i: Input, excludeId?: string, db: Prisma.TransactionClient = prisma): Promise<Conflict[]> {
  const out: Conflict[] = [];
  const pick = { id: true, membershipNo: true, fullName: true } as const;
  const notSelf = excludeId ? { id: { not: excludeId } } : {};
  if (i.phone) {
    const m = await db.member.findFirst({ where: { phone: i.phone, ...notSelf }, select: pick });
    if (m) out.push({ field: 'phone', ...m });
  }
  if (i.email) {
    const m = await db.member.findFirst({ where: { email: { equals: i.email, mode: 'insensitive' }, ...notSelf }, select: pick });
    if (m) out.push({ field: 'email', ...m });
  }
  const key = i.fullName ? nameKey(i.fullName) : '';
  if (key) {
    const all = await db.member.findMany({ where: notSelf, select: pick });
    const m = all.find((x) => nameKey(x.fullName) === key);
    if (m) out.push({ field: 'name', ...m });
  }
  return out;
}

export async function assertUnique(i: Input, excludeId?: string, db: Prisma.TransactionClient = prisma) {
  const c = await findConflicts(i, excludeId, db);
  if (!c.length) return;
  const x = c[0];
  throw new HttpError(409, `This ${LABEL[x.field]} is already used by ${x.fullName} (${x.membershipNo}). Phone numbers, emails and full names must be unique across all members`);
}