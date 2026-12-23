import type { Prisma } from '../generated/prisma';
import { prisma } from './prisma';

export const OFFICES = ['SYSTEM_ADMIN', 'CHURCH_ADMIN', 'CHURCH_CLERK', 'TREASURER'] as const;
export type Office = (typeof OFFICES)[number];
export const ROLE_LIMIT = 3;

/** Who may appoint whom. The primary admin (a System Administrator) appoints only the two church offices. */
export const GRANTS: Record<string, Office[]> = {
  SYSTEM_ADMIN: ['CHURCH_ADMIN', 'CHURCH_CLERK'],
  CHURCH_ADMIN: ['CHURCH_ADMIN', 'CHURCH_CLERK', 'TREASURER'],
  CHURCH_CLERK: ['CHURCH_ADMIN', 'CHURCH_CLERK', 'TREASURER'],
};

type Actor = { isPrimary: boolean; roles: { role: string }[] };

export const isOffice = (r: unknown): r is Office => (OFFICES as readonly string[]).includes(String(r));

export function grantable(actor: Actor): Office[] {
  const out = new Set<Office>();
  for (const r of actor.roles) for (const g of GRANTS[r.role] ?? []) out.add(g);
  return [...out];
}

/** An actor may manage an account only if every office it holds is one the actor may appoint. */
export function canManage(actor: Actor, target: Actor): boolean {
  if (target.isPrimary) return false;
  if (actor.isPrimary) return true;
  const mine = grantable(actor);
  const held = target.roles.filter((r) => isOffice(r.role));
  return held.length > 0 && held.every((r) => mine.includes(r.role as Office));
}

export const activeWhere = (now = new Date()) => ({
  revokedAt: null,
  startsAt: { lte: now },
  OR: [{ endsAt: null }, { endsAt: { gt: now } }],
});

export const seatsUsed = (role: Office, db: Prisma.TransactionClient = prisma) =>
  db.roleAssignment.count({ where: { role, ...activeWhere() } });