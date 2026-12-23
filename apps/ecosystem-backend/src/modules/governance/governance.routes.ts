import { Router, type RequestHandler } from 'express';
import bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { authenticate, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';
import { notify } from '../../services/notify';
import { attachApproved } from '../board/agenda.flow';
import { cleanEmail } from '../auth/auth.validator';
import type { AgendaStatus } from '../../generated/prisma';

export const governanceRoutes = Router();
const ready: RequestHandler = (_req, res, next) => {
  if (res.locals.user.mustChangePassword) throw new HttpError(403, 'Change your password first');
  next();
};
governanceRoutes.use(authenticate, ready);
const clerk = requireRole('CHURCH_CLERK');

const text = (v: unknown, what: string, max = 4000) => {
  const s = String(v ?? '').trim();
  if (!s || s.length > max) throw new HttpError(400, `${what} is required (up to ${max} characters)`);
  return s;
};
const has = (user: any, role: string) => user.roles.some((r: any) => r.role === role);
const ids = (user: any, role: string, field: 'departmentId' | 'committeeId'): string[] =>
  user.roles.filter((r: any) => r.role === role && r[field]).map((r: any) => r[field]);
const board = () => prisma.committee.upsert({
  where: { name: 'Church Board' }, create: { name: 'Church Board', type: 'CHURCH_BOARD' }, update: {},
});
const activeRoles = () => ({
  where: { revokedAt: null }, select: { id: true, role: true, user: { select: { fullName: true } } },
});

governanceRoutes.get('/overview', async (_req, res) => {
  const user = res.locals.user;
  const isClerk = has(user, 'CHURCH_CLERK');
  const isBoard = has(user, 'BOARD_MEMBER');
  const leads = ids(user, 'DEPARTMENT_LEADER', 'departmentId');
  const onCommittees = await prisma.committee.findMany({
    where: { id: { in: ids(user, 'COMMITTEE_MEMBER', 'committeeId') } },
  });
  const visible = [...leads, ...onCommittees.flatMap((c) => (c.departmentId ? [c.departmentId] : []))];

  const items = await prisma.agendaItem.findMany({
    where: {
      OR: [
        ...(isClerk ? [{ status: { not: 'DRAFT' as const } }] : []),
        ...(isBoard ? [{ status: { in: ['SCHEDULED', 'DECIDED'] as AgendaStatus[] } }] : []),
        { departmentId: { in: visible } },
      ],
    },
    include: { department: { select: { name: true } }, meeting: { select: { title: true, startsAt: true } } },
    orderBy: { updatedAt: 'desc' },
    take: 100,
  });
  const actions = await prisma.approvalAction.findMany({
    where: { entity: 'AgendaItem', entityId: { in: items.map((i) => i.id) } }, orderBy: { createdAt: 'asc' },
  });
  const actors = await prisma.user.findMany({
    where: { id: { in: actions.map((a) => a.actorId) } }, select: { id: true, fullName: true },
  });
  const names = new Map(actors.map((a) => [a.id, a.fullName]));

  res.json({
    isClerk,
    leads,
    departments: await prisma.department.findMany({
      where: isClerk ? {} : { id: { in: visible } },
      include: {
        members: { where: { leftAt: null }, select: { member: { select: { id: true, fullName: true } } } },
        roles: activeRoles(),
      },
      orderBy: { name: 'asc' },
    }),
    committees: isClerk ? await prisma.committee.findMany({ include: { roles: activeRoles() }, orderBy: { name: 'asc' } }) : [],
    boardMembers: isClerk ? await prisma.roleAssignment.findMany({
      where: { role: 'BOARD_MEMBER', revokedAt: null }, select: { id: true, user: { select: { fullName: true } } },
    }) : [],
    meetings: isClerk || isBoard ? await prisma.meeting.findMany({
      where: { committee: { type: 'CHURCH_BOARD' } }, orderBy: { startsAt: 'desc' }, take: 12,
    }) : [],
    items: items.map((i) => ({
      ...i,
      history: actions.filter((a) => a.entityId === i.id).map((a) => ({
        id: a.id, action: a.action, comment: a.comment, at: a.createdAt, by: names.get(a.actorId) ?? 'Unknown',
      })),
    })),
  });
});

// ----- Set up by the Church Clerk -----
governanceRoutes.post('/departments', clerk, async (req, res) => {
  const d = await prisma.department.create({
    data: { name: text(req.body?.name, 'Name', 100), description: String(req.body?.description ?? '').trim() || null },
  });
  await audit(res.locals.user.id, 'DEPARTMENT_CREATE', 'Department', d.id);
  res.status(201).json(d);
});

governanceRoutes.post('/departments/:id/members', clerk, async (req, res) => {
  const departmentId = String(req.params.id);
  const memberId = text(req.body?.memberId, 'Member', 60);
  if (await prisma.departmentMember.findFirst({ where: { departmentId, memberId, leftAt: null } }))
    throw new HttpError(409, 'Already in this department');
  await prisma.departmentMember.create({ data: { departmentId, memberId } });
  await audit(res.locals.user.id, 'DEPARTMENT_MEMBER_ADD', 'Department', departmentId, { memberId });
  res.status(201).json({ ok: true });
});

governanceRoutes.post('/departments/:id/members/:memberId/remove', clerk, async (req, res) => {
  const departmentId = String(req.params.id);
  const memberId = String(req.params.memberId);
  await prisma.departmentMember.updateMany({ where: { departmentId, memberId, leftAt: null }, data: { leftAt: new Date() } });
  await audit(res.locals.user.id, 'DEPARTMENT_MEMBER_REMOVE', 'Department', departmentId, { memberId });
  res.json({ ok: true });
});

governanceRoutes.post('/committees', clerk, async (req, res) => {
  const departmentId = String(req.body?.departmentId ?? '') || null;
  const c = await prisma.committee.create({
    data: { name: text(req.body?.name, 'Name', 100), departmentId, type: departmentId ? 'DEPARTMENTAL' : 'OTHER' },
  });
  await audit(res.locals.user.id, 'COMMITTEE_CREATE', 'Committee', c.id);
  res.status(201).json(c);
});

const APPOINTABLE = ['DEPARTMENT_LEADER', 'COMMITTEE_MEMBER', 'BOARD_MEMBER'] as const;

governanceRoutes.post('/appointments', clerk, async (req, res) => {
  const b = req.body ?? {};
  const role = APPOINTABLE.find((r) => r === b.role);
  if (!role) throw new HttpError(400, 'Unknown position');
  const departmentId = role === 'DEPARTMENT_LEADER' ? text(b.departmentId, 'Department', 60) : null;
  const committeeId = role === 'COMMITTEE_MEMBER' ? text(b.committeeId, 'Committee', 60) : null;
  const email = cleanEmail(b.email);
  const password = randomBytes(12).toString('base64url');
  const passwordHash = await bcrypt.hash(password, 12);
  const isNew = await prisma.$transaction(async (db) => {
    let user = await db.user.findUnique({ where: { email } });
    const created = !user;
    if (user && user.status !== 'ACTIVE') throw new HttpError(400, 'That account is not active');
    user ??= await db.user.create({
      data: { fullName: text(b.fullName, 'Name', 100), email, phone: text(b.phone, 'Phone', 20), passwordHash, status: 'ACTIVE' },
    });
    if (await db.roleAssignment.findFirst({ where: { userId: user.id, role, departmentId, committeeId, revokedAt: null } }))
      throw new HttpError(409, 'This person already holds that position');
    await db.roleAssignment.create({
      data: { userId: user.id, role, departmentId, committeeId, assignedById: res.locals.user.id },
    });
    await audit(res.locals.user.id, 'APPOINT', 'User', user.id, { role }, db);
    return created;
  }, { isolationLevel: 'Serializable' });
  res.status(201).json({ temporaryPassword: isNew ? password : null });
});

governanceRoutes.post('/appointments/:id/revoke', clerk, async (req, res) => {
  const reason = text(req.body?.reason, 'A reason', 500);
  const { count } = await prisma.roleAssignment.updateMany({
    where: { id: String(req.params.id), role: { in: [...APPOINTABLE] }, revokedAt: null },
    data: { revokedAt: new Date(), revokeReason: reason },
  });
  if (!count) throw new HttpError(404, 'Appointment not found');
  await audit(res.locals.user.id, 'APPOINTMENT_REVOKE', 'RoleAssignment', String(req.params.id), { reason });
  res.json({ ok: true });
});

governanceRoutes.post('/meetings', clerk, async (req, res) => {
  const startsAt = new Date(`${String(req.body?.startsAt)}:00+03:00`);
  if (Number.isNaN(startsAt.getTime())) throw new HttpError(400, 'Choose a date and time');
  const m = await prisma.meeting.create({
    data: {
      committeeId: (await board()).id, title: text(req.body?.title, 'Title', 200), startsAt,
      venue: String(req.body?.venue ?? '').trim() || null, createdById: res.locals.user.id,
    },
  });
  await audit(res.locals.user.id, 'MEETING_CREATE', 'Meeting', m.id);
  res.status(201).json(m);
});

// ----- Agenda items: department -> clerk -> Board -----
governanceRoutes.post('/items', async (req, res) => {
  const user = res.locals.user;
  const departmentId = String(req.body?.departmentId ?? '');
  if (!ids(user, 'DEPARTMENT_LEADER', 'departmentId').includes(departmentId))
    throw new HttpError(403, 'Only the department leader can do this');
  const item = await prisma.agendaItem.create({
    data: {
      committeeId: (await board()).id, departmentId, submittedById: user.id,
      title: text(req.body?.title, 'Title', 200), background: String(req.body?.background ?? '').trim() || null,
    },
  });
  await audit(user.id, 'AGENDA_CREATE', 'AgendaItem', item.id);
  res.status(201).json(item);
});

type Step = { from: AgendaStatus[]; to?: AgendaStatus; by: 'leader' | 'clerk' };
const STEPS: Record<string, Step> = {
  edit: { from: ['DRAFT', 'AMENDMENT_REQUESTED'], by: 'leader' },
  submit: { from: ['DRAFT', 'AMENDMENT_REQUESTED'], to: 'SUBMITTED', by: 'leader' },
  withdraw: { from: ['DRAFT', 'SUBMITTED', 'AMENDMENT_REQUESTED'], to: 'WITHDRAWN', by: 'leader' },
  review: { from: ['SUBMITTED'], to: 'UNDER_REVIEW', by: 'clerk' },
  amend: { from: ['SUBMITTED', 'UNDER_REVIEW'], to: 'AMENDMENT_REQUESTED', by: 'clerk' },
  approve: { from: ['SUBMITTED', 'UNDER_REVIEW'], to: 'SCHEDULED', by: 'clerk' },
  reject: { from: ['UNDER_REVIEW'], to: 'REJECTED', by: 'clerk' },
  schedule: { from: ['UNDER_REVIEW'], to: 'SCHEDULED', by: 'clerk' },
  defer: { from: ['SCHEDULED'], to: 'UNDER_REVIEW', by: 'clerk' },
  decide: { from: ['SCHEDULED'], to: 'DECIDED', by: 'clerk' },
};
const votes = (v: unknown) => {
  if (v === undefined || v === '') return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 1000) throw new HttpError(400, 'Votes must be whole numbers');
  return n;
};

governanceRoutes.post('/items/:id/:action', async (req, res) => {
  const user = res.locals.user;
  const id = String(req.params.id);
  const action = String(req.params.action);
  const step = Object.hasOwn(STEPS, action) ? STEPS[action] : undefined;
  const item = await prisma.agendaItem.findUnique({ where: { id }, include: { department: true } });
  if (!step || !item) throw new HttpError(404, 'Not found');
  const allowed = step.by === 'clerk'
    ? has(user, 'CHURCH_CLERK')
    : ids(user, 'DEPARTMENT_LEADER', 'departmentId').includes(item.departmentId ?? '');
  if (!allowed) throw new HttpError(403, 'Not allowed');

  const b = req.body ?? {};
  const data: Record<string, unknown> = step.to ? { status: step.to } : {};
  if (action === 'edit' || action === 'submit') {
    if (b.title !== undefined) data.title = text(b.title, 'Title', 200);
    if (b.background !== undefined) data.background = String(b.background).trim() || null;
    if (b.departmentDecision !== undefined) data.departmentDecision = String(b.departmentDecision).trim() || null;
  }
  if (action === 'submit') text(b.departmentDecision ?? item.departmentDecision, 'The department’s decision');
  const needsComment = ['withdraw', 'amend', 'reject', 'defer'].includes(action);
  const comment = needsComment ? text(b.comment, 'A reason', 1000) : null;
  if (action === 'schedule') {
    const meeting = await prisma.meeting.findFirst({
      where: { id: String(b.meetingId), committeeId: item.committeeId, status: { in: ['SCHEDULED', 'IN_PROGRESS'] } },
    });
    if (!meeting) throw new HttpError(400, 'Choose an open Board meeting');
    data.meetingId = meeting.id;
  }
  if (action === 'defer' || action === 'approve') data.meetingId = null;
  if (action === 'decide') {
    Object.assign(data, {
      boardDecision: text(b.boardDecision, 'The Board’s decision'),
      votesFor: votes(b.votesFor), votesAgainst: votes(b.votesAgainst), votesAbstain: votes(b.votesAbstain),
    });
  }

  await prisma.$transaction(async (db) => {
    const { count } = await db.agendaItem.updateMany({ where: { id, status: { in: step.from } }, data });
    if (!count) throw new HttpError(409, 'This item has moved on. Refresh the page');
    await db.approvalAction.create({
      data: {
        entity: 'AgendaItem', entityId: id, action, fromStatus: item.status,
        toStatus: step.to ?? item.status, comment, actorId: user.id,
      },
    });
    const resolution = String(b.resolution ?? '').trim();
    if (action === 'decide' && resolution && item.meetingId) {
      const year = new Date().getFullYear();
      const seq = await db.sequence.upsert({
        where: { key: `RES-${year}` }, create: { key: `RES-${year}`, value: 1 }, update: { value: { increment: 1 } },
      });
      await db.resolution.create({
        data: {
          reference: `RES-${year}-${String(seq.value).padStart(4, '0')}`, meetingId: item.meetingId,
          text: resolution, assignee: item.department?.name ?? null,
        },
      });
    }
    await audit(user.id, `AGENDA_${action.toUpperCase()}`, 'AgendaItem', id, undefined, db);
  });

  if (action === 'approve') await attachApproved();
  if (action !== 'edit') {
    const to = action === 'submit'
      ? await prisma.user.findMany({ where: { status: 'ACTIVE', roles: { some: { role: 'CHURCH_CLERK', revokedAt: null } } } })
      : await prisma.user.findMany({ where: { id: item.submittedById } });
    const message = `Crater SDA: agenda item "${item.title}" is now ${(step.to ?? item.status).replace(/_/g, ' ').toLowerCase()}.`;
    for (const u of to.filter((x) => x.id !== user.id))
      notify({ email: u.email }, 'Agenda update', message, undefined, { respectPrefs: true, userId: u.id }).catch((e) => console.error(e.message));
  }
  res.json({ ok: true });
});
