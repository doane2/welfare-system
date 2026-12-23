import { prisma } from './prisma';
import { todayNairobi } from './guards';

export type Celebration = { id: string; name: string; type: 'BIRTHDAY' | 'BAPTISM' | 'MEMBERSHIP'; on: string; daysAway: number; years: number };
type M = { id: string; fullName: string; dateOfBirth: Date | null; baptismDate: Date | null; joinedOn: Date | null };
const FIELDS = [['BIRTHDAY', 'dateOfBirth'], ['BAPTISM', 'baptismDate'], ['MEMBERSHIP', 'joinedOn']] as const;
const select = { id: true, fullName: true, dateOfBirth: true, baptismDate: true, joinedOn: true } as const;

function upcoming(d: Date, base: number, ty: number) {
  for (const y of [ty, ty + 1]) {
    const dim = new Date(Date.UTC(y, d.getUTCMonth() + 1, 0)).getUTCDate();
    const t = Date.UTC(y, d.getUTCMonth(), Math.min(d.getUTCDate(), dim));
    if (t >= base) return { t, years: y - d.getUTCFullYear() };
  }
  return null;
}

function listFor(m: M, base: number, ty: number, days: number): Celebration[] {
  const out: Celebration[] = [];
  for (const [type, field] of FIELDS) {
    const d = m[field];
    const n = d ? upcoming(d, base, ty) : null;
    if (!n || n.years < 1) continue;
    const away = Math.round((n.t - base) / 864e5);
    if (away > days) continue;
    out.push({ id: m.id, name: m.fullName, type, on: new Date(n.t).toISOString(), daysAway: away, years: n.years });
  }
  return out;
}
const order = (a: Celebration, b: Celebration) => a.daysAway - b.daysAway || a.name.localeCompare(b.name);

/** Upcoming birthdays and anniversaries (next 60 days) for one member and for the active members of the given cells. */
export async function celebrationsFor(memberId: string | null, cellIds: string[], days = 60) {
  const [ty, tm, td] = todayNairobi().split('-').map(Number);
  const base = Date.UTC(ty, tm - 1, td);
  const me = memberId ? await prisma.member.findUnique({ where: { id: memberId }, select }) : null;
  const rows = cellIds.length
    ? await prisma.cellMembership.findMany({ where: { cellId: { in: cellIds }, leftAt: null, member: { status: 'ACTIVE' } }, select: { cellId: true, member: { select } } })
    : [];
  const cells: Record<string, Celebration[]> = {};
  for (const id of cellIds) cells[id] = [];
  for (const r of rows) cells[r.cellId].push(...listFor(r.member, base, ty, days));
  for (const id of cellIds) cells[id].sort(order);
  return { mine: me ? listFor(me, base, ty, days).sort(order) : [], cells };
}