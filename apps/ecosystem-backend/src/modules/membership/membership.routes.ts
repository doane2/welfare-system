import { Router } from 'express';
import type { Prisma } from '../../generated/prisma';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { inviteState, issueInvite } from '../../lib/invite';
import { moveMembers } from '../../lib/cellMove';
import { assertUnique, findConflicts } from '../../lib/unique';
import { authenticate, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';

// The PDF registers, households and celebrations live in members.extras.routes.ts and are mounted before this router.
export const memberRoutes = Router();
memberRoutes.use(authenticate, requireRole('CHURCH_CLERK'));

const STATUSES = ['PENDING', 'ACTIVE', 'INACTIVE', 'TRANSFERRED', 'DECEASED'] as const;
const text = (v: unknown) => String(v ?? '').trim() || null;
const phoneNumber = (v: unknown) => {
  const p = String(v ?? '').replace(/\D/g, '').replace(/^0/, '254');
  if (!/^254[17]\d{8}$/.test(p)) throw new HttpError(400, 'Enter a valid Kenyan phone number');
  return p;
};
const date = (v: unknown, label: string) => {
  const s = text(v);
  if (!s) return null;
  const d = new Date(s);
  if (isNaN(+d) || !d.toISOString().startsWith(s) || d > new Date()) throw new HttpError(400, `Check the ${label}`);
  return d;
};

export function details(b: any) {
  const fullName = text(b.fullName)?.replace(/\s+/g, ' ');
  if (!fullName) throw new HttpError(400, 'Name required');
  const dateOfBirth = date(b.dateOfBirth, 'date of birth');
  const minor = !!dateOfBirth && Date.now() - +dateOfBirth < 18 * 365.25 * 86_400_000;
  const gender = text(b.gender);
  if (gender && !['Male', 'Female'].includes(gender)) throw new HttpError(400, 'Choose a gender from the list');
  const email = text(b.email)?.toLowerCase() ?? null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Enter a valid email address');
  return {
    fullName, dateOfBirth, gender,
    phone: minor && !text(b.phone) ? null : phoneNumber(b.phone),
    email,
    joinedOn: date(b.joinedOn, 'joining date'),
    baptismDate: date(b.baptismDate, 'baptism date'),
    nextOfKinName: text(b.nextOfKinName),
    nextOfKinPhone: text(b.nextOfKinPhone) ? phoneNumber(b.nextOfKinPhone) : null,
  };
}

async function household(b: any, db: Prisma.TransactionClient) {
  const name = text(b.householdName);
  if (name) return (await db.household.create({ data: { name } })).id;
  return text(b.householdId);
}

memberRoutes.get('/', async (_req, res) => {
  const rows = await prisma.member.findMany({
    select: {
      id: true, membershipNo: true, fullName: true, phone: true, email: true, gender: true, status: true,
      dateOfBirth: true, joinedOn: true, createdAt: true, nextOfKinName: true, welfareUserId: true,
      household: { select: { id: true, name: true } },
      cells: { where: { leftAt: null }, select: { cellId: true } },
      user: { select: { status: true, inviteExpiry: true } },
      history: { orderBy: { createdAt: 'desc' }, take: 1, select: { createdAt: true, reason: true } },
    },
    orderBy: { fullName: 'asc' },
  });
  res.json(rows.map(({ user, history, ...m }) => ({
    ...m, invite: inviteState(user), statusSince: history[0]?.createdAt ?? null, statusReason: history[0]?.reason ?? null,
  })));
});

// Live check used by the register form: lists every phone, email or name already in use.
memberRoutes.get('/check', async (req, res) => {
  const name = text(req.query.name);
  const raw = String(req.query.phone ?? '').replace(/\D/g, '').replace(/^0/, '254');
  const phone = /^254[17]\d{8}$/.test(raw) ? raw : null;
  const email = text(req.query.email)?.toLowerCase() ?? null;
  const exclude = text(req.query.exclude) ?? undefined;
  const conflicts = await findConflicts({ fullName: name, phone, email }, exclude);
  const account = email ? await prisma.user.findUnique({ where: { email }, select: { id: true } }) : null;
  res.json({ conflicts, emailTaken: !!account && !conflicts.some((c) => c.field === 'email') });
});

memberRoutes.post('/invite-batch', async (req, res) => {
  const ids: string[] = Array.isArray(req.body?.memberIds) ? [...new Set<string>(req.body.memberIds.map(String))].slice(0, 200) : [];
  if (!ids.length) throw new HttpError(400, 'Choose at least one member');
  const names = new Map((await prisma.member.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true } })).map((m) => [m.id, m.fullName]));
  const out = { sent: 0, already: 0, failed: 0, skipped: 0, problems: [] as { name: string; reason: string }[] };
  for (const id of ids) {
    const r = await issueInvite(id, res.locals.user.id);
    out[r.state]++;
    if ((r.state === 'skipped' || r.state === 'failed') && out.problems.length < 10) out.problems.push({ name: names.get(id) ?? id, reason: r.reason ?? 'Not sent' });
  }
  res.json(out);
});

memberRoutes.post('/bulk-cell', async (req, res) => {
  const ids = Array.isArray(req.body?.memberIds) ? req.body.memberIds : [];
  res.json(await moveMembers(ids, String(req.body?.cellId ?? ''), text(req.body?.reason), res.locals.user.id));
});

memberRoutes.get('/:id', async (req, res) => {
  const member = await prisma.member.findUniqueOrThrow({
    where: { id: String(req.params.id) },
    include: {
      household: { include: { members: { select: { id: true, fullName: true } } } },
      history: { orderBy: { createdAt: 'desc' } },
      cells: { orderBy: { joinedAt: 'desc' }, include: { cell: { select: { name: true } } } },
      user: { select: { status: true, inviteExpiry: true, lastLoginAt: true } },
    },
  });
  await audit(res.locals.user.id, 'MEMBER_VIEW', 'Member', member.id);
  const { user, ...rest } = member;
  res.json({ ...rest, invite: inviteState(user), lastLoginAt: user?.lastLoginAt ?? null });
});

memberRoutes.post('/', async (req, res) => {
  const b = req.body ?? {};
  if (!b.consent) throw new HttpError(400, 'Consent is required');
  const data = details(b);
  const by = res.locals.user.id;
  const cellId = text(b.cellId);

  const member = await prisma.$transaction(async (db) => {
    await assertUnique(data, undefined, db);
    if (cellId) {
      const cell = await db.prayerCell.findUnique({ where: { id: cellId } });
      if (cell?.status !== 'ACTIVE') throw new HttpError(400, 'Choose an active cell');
    }
    const householdId = await household(b, db);
    const seq = await db.sequence.upsert({
      where: { key: 'MEMBER' }, create: { key: 'MEMBER', value: 1 }, update: { value: { increment: 1 } },
    });
    const created = await db.member.create({
      data: {
        ...data, householdId, membershipNo: `CSDA-${String(seq.value).padStart(4, '0')}`,
        status: 'ACTIVE', consentAt: new Date(), verifiedById: by, verifiedAt: new Date(),
        history: { create: { toStatus: 'ACTIVE', changedById: by } },
        cells: cellId ? { create: { cellId } } : undefined,
      },
    });
    await audit(by, 'MEMBER_CREATE', 'Member', created.id, undefined, db);
    return created;
  }, { isolationLevel: 'Serializable' });

  let invite: any = null;
  if (b.sendInvite !== false) {
    invite = await issueInvite(member.id, by).catch((e) => ({ state: 'failed', reason: (e as Error).message }));
  }
  res.status(201).json({ ...member, invite });
});

memberRoutes.patch('/:id', async (req, res) => {
  const id = String(req.params.id);
  const b = req.body ?? {};
  const data = details(b);
  await prisma.$transaction(async (db) => {
    await assertUnique(data, id, db);
    const householdId = await household(b, db);
    await db.member.update({ where: { id }, data: { ...data, householdId } });
    // Leaving a household ends the member's role as its head.
    await db.household.updateMany({ where: { headId: id, ...(householdId ? { id: { not: householdId } } : {}) }, data: { headId: null } });
    await audit(res.locals.user.id, 'MEMBER_UPDATE', 'Member', id, undefined, db);
  }, { isolationLevel: 'Serializable' });
  res.json({ ok: true });
});

memberRoutes.delete('/:id', async (req, res) => {
  const id = String(req.params.id);
  const by = res.locals.user.id;
  await prisma.$transaction(async (db) => {
    const m = await db.member.findUniqueOrThrow({
      where: { id },
      include: {
        user: { include: { roles: { where: { revokedAt: null, role: { not: 'MEMBER' } } } } },
        _count: { select: { contributions: true, pledges: true, attendance: true, departments: true, deptHistory: true } },
      },
    });
    const c = m._count;
    if (c.contributions || c.pledges || c.attendance || c.departments || c.deptHistory)
      throw new HttpError(409, 'This member has contribution, attendance or department records. Mark them Inactive instead so the history is kept');
    if (m.user?.roles.length) throw new HttpError(409, 'This member holds an office. Revoke it first');
    if (m.user) {
      await db.roleAssignment.updateMany({ where: { userId: m.user.id, revokedAt: null }, data: { revokedAt: new Date(), revokeReason: 'Member record deleted' } });
      await db.user.update({
        where: { id: m.user.id },
        data: { memberId: null, status: 'DEACTIVATED', email: null, phone: `deleted:${m.user.id}`, inviteTokenHash: null, inviteExpiry: null, tokenVersion: { increment: 1 } },
      });
    }
    await db.household.updateMany({ where: { headId: id }, data: { headId: null } });
    await db.cellMembership.deleteMany({ where: { memberId: id } });
    await db.memberHistory.deleteMany({ where: { memberId: id } });
    await db.consentRecord.deleteMany({ where: { memberId: id } });
    await db.member.delete({ where: { id } });
    if (m.householdId && !(await db.member.count({ where: { householdId: m.householdId } })))
      await db.household.delete({ where: { id: m.householdId } });
    await audit(by, 'MEMBER_DELETE', 'Member', id, { membershipNo: m.membershipNo, name: m.fullName, reason: text(req.body?.reason) }, db);
  }, { isolationLevel: 'Serializable' });
  res.json({ ok: true });
});

memberRoutes.post('/:id/invite', async (req, res) => {
  res.json(await issueInvite(String(req.params.id), res.locals.user.id));
});

memberRoutes.post('/:id/status', async (req, res) => {
  const id = String(req.params.id);
  const status = STATUSES.find((s) => s === req.body?.status);
  const reason = text(req.body?.reason);
  const by = res.locals.user.id;
  if (!status) throw new HttpError(400, 'Choose a status');
  await prisma.$transaction(async (db) => {
    const m = await db.member.findUniqueOrThrow({ where: { id } });
    if (m.status === status) throw new HttpError(409, 'The member already has that status');
    const verifying = m.status === 'PENDING' && status === 'ACTIVE';
    if (!verifying && !reason) throw new HttpError(400, 'A reason is required');
    await db.member.update({
      where: { id },
      data: { status, ...(verifying ? { verifiedById: by, verifiedAt: new Date() } : {}) },
    });
    await db.memberHistory.create({ data: { memberId: id, fromStatus: m.status, toStatus: status, reason, changedById: by } });
    if (status === 'TRANSFERRED' || status === 'DECEASED') {
      await db.cellMembership.updateMany({ where: { memberId: id, leftAt: null }, data: { leftAt: new Date(), transferReason: reason } });
      await db.roleAssignment.updateMany({
        where: { revokedAt: null, role: { in: ['CELL_LEADER', 'CELL_SECRETARY'] }, user: { memberId: id } },
        data: { revokedAt: new Date(), revokeReason: `Member ${status.toLowerCase()}` },
      });
      await db.household.updateMany({ where: { headId: id }, data: { headId: null } });
      // Only ordinary member logins: office holders are handled by the administrator.
      await db.user.updateMany({
        where: { memberId: id, isPrimary: false, roles: { none: { revokedAt: null, role: { not: 'MEMBER' } } } },
        data: { status: 'DEACTIVATED', tokenVersion: { increment: 1 } },
      });
    }
    await audit(by, 'MEMBER_STATUS', 'Member', id, { status }, db);
  }, { isolationLevel: 'Serializable' });
  res.json({ ok: true });
});

memberRoutes.post('/:id/cell', async (req, res) => {
  const memberId = String(req.params.id);
  const cellId = String(req.body?.cellId ?? '');
  const reason = String(req.body?.reason ?? '').trim();
  await prisma.$transaction(async (db) => {
    const member = await db.member.findUniqueOrThrow({ where: { id: memberId } });
    if (member.status !== 'ACTIVE') throw new HttpError(400, 'Only active members can join a cell');
    const cell = await db.prayerCell.findUnique({ where: { id: cellId } });
    if (cell?.status !== 'ACTIVE') throw new HttpError(400, 'Choose an active cell');
    const current = await db.cellMembership.findFirst({ where: { memberId, leftAt: null } });
    if (current?.cellId === cellId) throw new HttpError(409, 'Already in that cell');
    if (current) {
      if (!reason) throw new HttpError(400, 'A reason is required for a transfer');
      await db.cellMembership.update({ where: { id: current.id }, data: { leftAt: new Date(), transferReason: reason } });
      await db.roleAssignment.updateMany({
        where: { cellId: current.cellId, revokedAt: null, role: { in: ['CELL_LEADER', 'CELL_SECRETARY'] }, user: { memberId } },
        data: { revokedAt: new Date(), revokeReason: 'Member moved to another prayer cell' },
      });
    }
    await db.cellMembership.create({ data: { memberId, cellId } });
    await audit(res.locals.user.id, 'MEMBER_CELL', 'Member', memberId, { cellId, reason }, db);
  }, { isolationLevel: 'Serializable' });
  res.json({ ok: true });
});