import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { HttpError } from '../../middleware/errorHandler';
import { signedIn, staff } from '../../lib/guards';
import * as svc from '../committees/committees.service';
import { POSITIONS, SINGLE_SEATS, day, pick, str } from '../committees/committees.validator';
import { db, ensureAccount, has, leadsDept, searchMembers, tellUsers, SYNC_TAG, J } from './board.lib';

/** Mounted before the original committee routes: members now come from the church register, and department leaders can manage their committee's seats. */
export const committeeExtraRoutes = Router();

const OPEN = () => [{ endsAt: null }, { endsAt: { gt: new Date() } }];
const committeeOr404 = async (id: string) => {
  const c = await db.committee.findUnique({ where: { id } });
  if (!c) throw new HttpError(404, 'Committee not found');
  return c;
};
const mayManage = (u: any, c: any) => has(u, 'CHURCH_CLERK') || leadsDept(u, c.departmentId);

async function appointMember(actor: any, c: any, b: any) {
  if (c.archivedAt) throw new HttpError(409, 'This committee is archived. Restore it first');
  if (c.type === 'CHURCH_BOARD') throw new HttpError(409, 'Church Board seats are automatic. Add the Pastor, Elders and Deacons on the Church Board tab of Governance');
  const position = pick(b.position || 'MEMBER', POSITIONS, 'Position');
  const startsAt = day(b.startsAt, 'Start date') ?? new Date();
  let endsAt = day(b.endsAt, 'End date');
  if (!endsAt) { endsAt = new Date(startsAt); endsAt.setMonth(endsAt.getMonth() + c.termMonths); }
  if (endsAt <= startsAt) throw new HttpError(400, 'The term must end after it starts');
  const out = await prisma.$transaction(async (tx: any) => {
    const acc = await ensureAccount(str(b.memberId, 'Member', 60), tx);
    if (await tx.roleAssignment.findFirst({ where: { role: 'COMMITTEE_MEMBER', committeeId: c.id, userId: acc.user.id, revokedAt: null, OR: OPEN() } }))
      throw new HttpError(409, `${acc.member.fullName} already serves on this committee`);
    if (SINGLE_SEATS.includes(position) && (await tx.roleAssignment.findFirst({ where: { role: 'COMMITTEE_MEMBER', committeeId: c.id, position, revokedAt: null, OR: OPEN() } })))
      throw new HttpError(409, `The ${position.toLowerCase().replace(/_/g, ' ')} seat is taken. Retire that person first`);
    const seat = await tx.roleAssignment.create({ data: { userId: acc.user.id, role: 'COMMITTEE_MEMBER', committeeId: c.id, position, startsAt, endsAt, assignedById: actor.id } });
    await audit(actor.id, 'committee.appoint', 'Committee', c.id, J({ seat: seat.id, userId: acc.user.id, name: acc.member.fullName, position, startsAt, endsAt }), tx);
    return acc;
  }, { isolationLevel: 'Serializable', timeout: 15000 });
  await tellUsers([out.user.id], 'Committee appointment', `Crater SDA: you have been appointed ${position.toLowerCase().replace(/_/g, ' ')} of ${c.name}.`);
  return out;
}

async function deptDefaults(departmentId: string | null) {
  if (!departmentId) return { chair: null as string | null, secretary: null as string | null };
  const rows: any[] = await db.departmentMember.findMany({ where: { departmentId, leftAt: null, role: { in: ['LEADER', 'SECRETARY'] } } });
  return { chair: rows.find((r) => r.role === 'LEADER')?.memberId ?? null, secretary: rows.find((r) => r.role === 'SECRETARY')?.memberId ?? null };
}

async function seatPeople(actor: any, c: any, people: { memberId: string; position: string }[]) {
  const passwords: { name: string; temporaryPassword: string }[] = [];
  const warnings: string[] = [];
  const seen = new Set<string>();
  for (const p of people) {
    if (!p.memberId || seen.has(p.memberId)) continue;
    seen.add(p.memberId);
    try {
      const r = await appointMember(actor, c, { memberId: p.memberId, position: p.position });
      if (r.temporaryPassword) passwords.push({ name: r.member.fullName, temporaryPassword: r.temporaryPassword });
    } catch (e: any) {
      const m: any = await db.member.findUnique({ where: { id: p.memberId }, select: { fullName: true } });
      warnings.push(`${m?.fullName ?? p.memberId}: ${e?.message ?? 'could not be added'}`);
    }
  }
  return { passwords, warnings };
}

committeeExtraRoutes.get('/people', ...signedIn, async (req, res) => {
  if (!has(res.locals.user, 'CHURCH_CLERK', 'CHURCH_ADMIN', 'DEPARTMENT_LEADER')) throw new HttpError(403, 'Not allowed');
  res.json(await searchMembers(String(req.query.q ?? '').trim()));
});

committeeExtraRoutes.post('/setup', ...signedIn, staff('CHURCH_CLERK'), async (req, res) => {
  const u = res.locals.user, b = req.body ?? {};
  const c = await svc.create(u, b);
  const d = await deptDefaults(c.departmentId);
  const chair = String(b.chairMemberId || d.chair || '');
  const secretary = String(b.secretaryMemberId || d.secretary || '');
  const rest: string[] = Array.isArray(b.memberIds) ? b.memberIds.map(String) : [];
  const out = await seatPeople(u, c, [
    { memberId: chair, position: 'CHAIRPERSON' }, { memberId: secretary, position: 'SECRETARY' }, ...rest.map((m) => ({ memberId: m, position: 'MEMBER' })),
  ]);
  res.status(201).json({ committee: c, ...out });
});

committeeExtraRoutes.post('/seed-departmental', ...signedIn, staff('CHURCH_CLERK'), async (_req, res) => {
  const u = res.locals.user;
  const depts: any[] = await db.department.findMany({ where: { archivedAt: null }, select: { id: true, name: true } });
  const have: any[] = await db.committee.findMany({ where: { departmentId: { not: null } }, select: { departmentId: true } });
  const done = new Set<string>(have.map((h) => h.departmentId));
  let created = 0;
  const warnings: string[] = [];
  for (const d of depts) {
    if (done.has(d.id)) continue;
    const name = `${d.name} Committee`;
    if (await db.committee.findUnique({ where: { name } })) continue;
    const c = await db.committee.create({ data: { name, type: 'DEPARTMENTAL', departmentId: d.id } });
    await audit(u.id, 'committee.create', 'Committee', c.id, { name, type: 'DEPARTMENTAL' });
    const dd = await deptDefaults(d.id);
    const r = await seatPeople(u, c, [{ memberId: dd.chair ?? '', position: 'CHAIRPERSON' }, { memberId: dd.secretary ?? '', position: 'SECRETARY' }]);
    warnings.push(...r.warnings);
    created++;
  }
  res.json({ created, warnings });
});

committeeExtraRoutes.get('/:id/access', ...signedIn, async (req, res) => {
  const c = await committeeOr404(String(req.params.id));
  res.json({ canManage: mayManage(res.locals.user, c) });
});

committeeExtraRoutes.post('/:id/members', ...signedIn, async (req, res) => {
  const u = res.locals.user, c = await committeeOr404(String(req.params.id));
  if (!mayManage(u, c)) throw new HttpError(403, 'Only the Church Clerk or the department leader can do this');
  const r = await appointMember(u, c, req.body ?? {});
  res.status(201).json({ ok: true, temporaryPassword: r.temporaryPassword });
});

committeeExtraRoutes.post('/:id/members/:rowId/retire', ...signedIn, async (req, res) => {
  const u = res.locals.user, c = await committeeOr404(String(req.params.id));
  if (!mayManage(u, c)) throw new HttpError(403, 'Only the Church Clerk or the department leader can do this');
  const reason = str(req.body?.reason, 'A reason', 500);
  const row = await db.roleAssignment.findFirst({ where: { id: String(req.params.rowId), committeeId: c.id, role: { in: ['COMMITTEE_MEMBER', 'BOARD_MEMBER'] }, revokedAt: null } });
  if (!row) throw new HttpError(404, 'Seat not found');
  if (row.assignedById === SYNC_TAG) throw new HttpError(409, 'This Board seat follows the person\u2019s office. End the office instead');
  await db.roleAssignment.update({ where: { id: row.id }, data: { revokedAt: new Date(), revokeReason: reason } });
  await audit(u.id, 'committee.seat.retire', 'Committee', c.id, { seat: row.id, userId: row.userId, position: row.position, reason });
  res.json({ ok: true });
});