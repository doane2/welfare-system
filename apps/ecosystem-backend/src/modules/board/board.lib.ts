import bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { prisma } from '../../lib/prisma';
import { HttpError } from '../../middleware/errorHandler';
import { notify } from '../../services/notify';
import { phone254 } from '../../lib/guards';

export const db: any = prisma;
export const SYNC_TAG = 'board-sync';
export const OFFICES = ['PASTOR', 'ELDER', 'DEACON', 'DEACONESS'] as const;
export const OFFICE_LABEL: Record<string, string> = {
  PASTOR: 'Pastor', ELDER: 'Elder', DEACON: 'Deacon', DEACONESS: 'Deaconess',
  DEPARTMENT_LEADER: 'Department leader', CHURCH_CLERK: 'Church Clerk', TREASURER: 'Treasurer',
};
const RANK: Record<string, number> = { PASTOR: 1, ELDER: 2, TREASURER: 3, CHURCH_CLERK: 4, DEPARTMENT_LEADER: 5, DEACON: 6, DEACONESS: 7 };

export const live = (now = new Date()) => ({ revokedAt: null, startsAt: { lte: now }, OR: [{ endsAt: null }, { endsAt: { gt: now } }] });
export const has = (u: any, ...r: string[]) => u.roles.some((x: any) => r.includes(x.role));
export const leadsDept = (u: any, id?: string | null) => !!id && u.roles.some((r: any) => r.role === 'DEPARTMENT_LEADER' && r.departmentId === id);
export const flag = (v: unknown) => v === true || v === 'on' || v === 'true';
export const J = (o: unknown) => JSON.parse(JSON.stringify(o));
export const nairobiWhen = (d: Date) => d.toLocaleString('en-GB', { timeZone: 'Africa/Nairobi', dateStyle: 'full', timeStyle: 'short' });

/** Finds the portal account of a register member, creating one (temporary password) when there is none. */
export async function ensureAccount(memberId: string, tx: any = db) {
  const member = await tx.member.findUnique({ where: { id: memberId } });
  if (!member || member.status !== 'ACTIVE') throw new HttpError(400, 'Choose an active member from the church register');
  const found = await tx.user.findUnique({ where: { memberId } });
  if (found) {
    if (found.status !== 'ACTIVE') throw new HttpError(400, `${member.fullName}'s portal account is not active`);
    return { user: found, member, temporaryPassword: null as string | null };
  }
  if (!member.phone) throw new HttpError(400, `${member.fullName} has no phone number in the register. Add one so a portal account can be created`);
  const phone = phone254(member.phone);
  if (await tx.user.findUnique({ where: { phone } })) throw new HttpError(409, `The phone number of ${member.fullName} is already used by another account`);
  const mail = member.email ? String(member.email).toLowerCase() : null;
  const email = mail && !(await tx.user.findUnique({ where: { email: mail } })) ? mail : null;
  const temporaryPassword = randomBytes(12).toString('base64url');
  const user = await tx.user.create({
    data: { fullName: member.fullName, email, phone, passwordHash: await bcrypt.hash(temporaryPassword, 12), status: 'ACTIVE', memberId },
  });
  return { user, member, temporaryPassword };
}

/** In-app notice plus email and SMS where the person has them. */
export async function tellUsers(ids: string[], title: string, body: string, o: { email?: boolean; sms?: boolean; reminder?: boolean } = {}) {
  const users: any[] = await db.user.findMany({ where: { id: { in: [...new Set(ids)] }, status: 'ACTIVE' }, select: { id: true, email: true, phone: true } });
  if (!users.length) return;
  await db.notification.createMany({ data: users.map((u) => ({ userId: u.id, title, body, status: 'SENT', sentAt: new Date() })) });
  for (const u of users) {
    const email = o.email === false ? null : u.email;
    const phone = o.sms === false ? null : u.phone;
    if (!email && !phone) continue;
    notify({ email, phone }, title, body, undefined, { respectPrefs: true, reminder: o.reminder === true, userId: u.id }).catch((e: any) => console.error('[board notify]', e?.message));
  }
}

export async function usersWithRole(role: string): Promise<string[]> {
  const rows: any[] = await db.roleAssignment.findMany({ where: { role, ...live() }, select: { userId: true } });
  return [...new Set(rows.map((r) => r.userId as string))];
}

export const boardCommittee = () => db.committee.upsert({ where: { name: 'Church Board' }, create: { name: 'Church Board', type: 'CHURCH_BOARD' }, update: {} });

export async function searchMembers(q: string) {
  if (q.length < 2) return [];
  const rows: any[] = await db.member.findMany({
    where: { status: 'ACTIVE', OR: [{ fullName: { contains: q, mode: 'insensitive' } }, { membershipNo: { contains: q, mode: 'insensitive' } }] },
    take: 12, orderBy: { fullName: 'asc' }, select: { id: true, fullName: true, membershipNo: true, user: { select: { id: true } } },
  });
  return rows.map((m) => ({ id: m.id, fullName: m.fullName, membershipNo: m.membershipNo, hasLogin: !!m.user }));
}

export type Entry = {
  key: string; memberId: string | null; userId: string | null; name: string; titles: string[]; kinds: string[];
  tags: { label: string; kind: string }[]; rank: number; isChair: boolean; endsAt: Date | null;
};

/** Who sits on the Church Board right now, in order: Pastor, Elders, Treasurer, Clerk, Department leaders, Deacons, Deaconesses. */
export async function boardEntries(now = new Date()): Promise<Entry[]> {
  const [offices, leaders, officers, charges] = (await Promise.all([
    db.churchOffice.findMany({ where: live(now) }),
    db.departmentMember.findMany({ where: { role: 'LEADER', leftAt: null, department: { archivedAt: null } }, include: { department: { select: { id: true, name: true } } } }),
    db.roleAssignment.findMany({ where: { role: { in: ['CHURCH_CLERK', 'TREASURER'] }, ...live(now) }, include: { user: { select: { id: true, fullName: true, memberId: true } } } }),
    db.elderCharge.findMany({ where: { revokedAt: null } }),
  ])) as any[][];
  const memberIds = [...new Set<string>([...offices.map((o) => o.memberId), ...leaders.map((l) => l.memberId), ...officers.map((r) => r.user.memberId).filter(Boolean), ...charges.map((c) => c.elderMemberId)])];
  const [members, users, depts] = (await Promise.all([
    db.member.findMany({ where: { id: { in: memberIds } }, select: { id: true, fullName: true } }),
    db.user.findMany({ where: { memberId: { in: memberIds } }, select: { id: true, memberId: true } }),
    db.department.findMany({ where: { id: { in: [...new Set<string>(charges.map((c) => c.departmentId))] } }, select: { id: true, name: true } }),
  ])) as any[][];
  const mName = new Map<string, string>(members.map((m) => [m.id, m.fullName]));
  const uOf = new Map<string, string>(users.map((u) => [u.memberId, u.id]));
  const dName = new Map<string, string>(depts.map((d) => [d.id, d.name]));
  const map = new Map<string, Entry>();
  const add = (memberId: string | null, userId: string | null, name: string, kind: string) => {
    const key = memberId ? `m:${memberId}` : `u:${userId}`;
    let e = map.get(key);
    if (!e) { e = { key, memberId, userId: userId ?? (memberId ? uOf.get(memberId) ?? null : null), name, titles: [], kinds: [], tags: [], rank: 99, isChair: false, endsAt: null }; map.set(key, e); }
    if (!e.kinds.includes(kind)) e.kinds.push(kind);
    return e;
  };
  for (const o of offices) {
    const e = add(o.memberId, null, mName.get(o.memberId) ?? 'Unknown', o.office);
    if (o.isChair) e.isChair = true;
    if (o.office === 'ELDER' && o.title) (e as any).elderTitle = o.title;
    if (o.endsAt) e.endsAt = o.endsAt;
  }
  for (const l of leaders) {
    const e = add(l.memberId, null, mName.get(l.memberId) ?? 'Unknown', 'DEPARTMENT_LEADER');
    e.tags.push({ label: l.department.name, kind: 'LEADER' });
  }
  for (const r of officers) add(r.user.memberId ?? null, r.user.id, r.user.fullName, r.role);
  for (const c of charges) {
    const e = map.get(`m:${c.elderMemberId}`);
    if (e && e.kinds.includes('ELDER')) e.tags.push({ label: dName.get(c.departmentId) ?? 'Department', kind: 'ELDER_IN_CHARGE' });
  }
  const out = [...map.values()];
  for (const e of out) {
    e.rank = e.isChair ? 0 : Math.min(...e.kinds.map((k) => RANK[k] ?? 99));
    e.titles = [...e.kinds].sort((a, b) => (RANK[a] ?? 99) - (RANK[b] ?? 99)).map((k) => (k === 'PASTOR' && e.isChair ? 'Pastor (Chairman)' : k === 'ELDER' && (e as any).elderTitle ? (e as any).elderTitle : OFFICE_LABEL[k] ?? k));
  }
  return out.sort((a, b) => a.rank - b.rank || Number((b as any).elderTitle === 'First Elder') - Number((a as any).elderTitle === 'First Elder') || a.name.localeCompare(b.name));
}

/** Sorts any list of people into the Board's order. */
export async function inBoardOrder<T>(rows: T[], userIdOf: (r: T) => string): Promise<T[]> {
  const order = new Map((await boardEntries()).map((e, i) => [e.userId, i]));
  return [...rows].sort((a, b) => (order.get(userIdOf(a)) ?? 999) - (order.get(userIdOf(b)) ?? 999));
}

const positionOf = (e: Entry) => (e.isChair ? 'CHAIRPERSON' : e.kinds.includes('CHURCH_CLERK') ? 'SECRETARY' : e.kinds.includes('TREASURER') ? 'TREASURER' : 'MEMBER');

let busy: Promise<any> | null = null;
/** Keeps BOARD_MEMBER access in line with who qualifies. Safe to call often. */
export function syncBoard() {
  if (!busy) busy = doSync().finally(() => { busy = null; });
  return busy;
}
async function doSync() {
  const now = new Date();
  const board = await boardCommittee();
  const entries = await boardEntries(now);
  const want = new Map<string, string>();
  for (const e of entries) if (e.userId) want.set(e.userId, positionOf(e));
  let seats: any[] = await db.roleAssignment.findMany({ where: { role: 'BOARD_MEMBER', revokedAt: null } });
  let added = 0, removed = 0;
  for (const s of seats) {
    if (s.assignedById !== SYNC_TAG) continue;
    if (!want.has(s.userId)) { await db.roleAssignment.update({ where: { id: s.id }, data: { revokedAt: now, revokeReason: 'No longer qualifies for the Church Board' } }); removed++; }
    else if (s.position !== want.get(s.userId)) await db.roleAssignment.update({ where: { id: s.id }, data: { position: want.get(s.userId) } });
  }
  seats = await db.roleAssignment.findMany({ where: { role: 'BOARD_MEMBER', revokedAt: null, OR: [{ endsAt: null }, { endsAt: { gt: now } }] } });
  const held = new Set<string>(seats.map((s) => s.userId));
  for (const [userId, position] of want) {
    if (held.has(userId)) continue;
    await db.roleAssignment.create({ data: { userId, role: 'BOARD_MEMBER', committeeId: board.id, position, assignedById: SYNC_TAG } });
    await db.notification.create({ data: { userId, title: 'Church Board', body: 'Crater SDA: you are now a member of the Church Board. Open Church Board in the portal.', status: 'SENT', sentAt: now } });
    added++;
  }
  return { added, removed };
}