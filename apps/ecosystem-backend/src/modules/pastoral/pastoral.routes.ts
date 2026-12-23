import { Router } from 'express';
import type { RequestHandler } from 'express';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { HttpError } from '../../middleware/errorHandler';
import { dateOnly, iso, opt, signedIn, staff, text, todayNairobi } from '../../lib/guards';
import { seal, unseal } from '../../lib/crypto';

export const pastoralRoutes = Router();
pastoralRoutes.use(...signedIn);
const clerk = staff('CHURCH_CLERK');
const TYPES = ['VISIT', 'ILLNESS', 'BEREAVEMENT', 'COUNSELLING', 'SPIRITUAL', 'OTHER'];
const BASES = ['REQUESTED_BY_MEMBER', 'MEMBER_CONSENTED', 'URGENT_WELFARE'];
const accessOf = (userId: string) => prisma.pastoralAccess.findFirst({ where: { userId, revokedAt: null } });

const isClerk = (u: any) => u.roles.some((r: any) => r.role === 'CHURCH_CLERK');
// The Clerk can always hold cases. Everyone else needs to be on the access list.
const canHold = async (userId: string) => !!(await accessOf(userId)) || !!(await prisma.roleAssignment.findFirst({
  where: { userId, role: 'CHURCH_CLERK', revokedAt: null, OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] },
}));
// Notifications never say why someone is receiving care.
const tell = (userId: string, body: string) => prisma.notification.create({ data: { userId, title: 'Pastoral care', body, status: 'SENT', sentAt: new Date() } }).catch(() => {});
const memberNames = async (ids: string[]) => new Map((await prisma.member.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true } })).map((m) => [m.id, m.fullName]));
const userNames = async (ids: string[]) => new Map((await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true } })).map((u) => [u.id, u.fullName]));

pastoralRoutes.get('/me', async (_req, res) => {
  const u = res.locals.user, onList = !!(await accessOf(u.id));
  res.json({ access: onList || isClerk(u), onList });
});

// ----- members: ask for care and follow their own requests. Concerns and notes are never returned here -----
pastoralRoutes.get('/mine', async (_req, res) => {
  const memberId = res.locals.user.memberId;
  if (!memberId) return void res.json({ linked: false, items: [] });
  const rows = await prisma.pastoralCase.findMany({ where: { memberId, basis: { in: ['REQUESTED_BY_MEMBER', 'MEMBER_CONSENTED'] } }, orderBy: { createdAt: 'desc' }, take: 20 });
  const names = await userNames(rows.map((r) => r.assignedToId).filter(Boolean));
  res.json({ linked: true, items: rows.map((r) => ({ id: r.id, type: r.type, status: r.status, openedOn: iso(r.openedOn), nextVisitOn: iso(r.nextVisitOn), carer: names.get(r.assignedToId) ?? null, visitReply: r.visitReply, proposedOn: iso(r.proposedOn), canRate: r.status === 'CLOSED' && !!r.assignedToId && !r.feedbackRating })) });
});

pastoralRoutes.post('/requests', async (req, res) => {
  const u = res.locals.user, b = req.body ?? {};
  if (!u.memberId) throw new HttpError(400, 'Your account is not linked to a member record. Ask the Church Clerk to link it');
  const type = TYPES.find((t) => t === b.type);
  if (!type) throw new HttpError(400, 'Choose the kind of care');
  if (await prisma.pastoralCase.findFirst({ where: { memberId: u.memberId, status: 'REQUESTED' } })) throw new HttpError(409, 'You already have a request waiting for the Clerk');
  const c = await prisma.pastoralCase.create({
    data: { memberId: u.memberId, type, basis: 'REQUESTED_BY_MEMBER', status: 'REQUESTED', assignedToId: '', createdById: u.id, openedOn: dateOnly(todayNairobi(), 'Today'), concernSealed: seal(text(b.concern, 'Your message', 2000)) },
  });
  const clerks = await prisma.roleAssignment.findMany({ where: { role: 'CHURCH_CLERK', revokedAt: null }, select: { userId: true } });
  for (const id of new Set(clerks.map((x) => x.userId))) await tell(id, 'A member has sent a pastoral care request. Open Pastoral care in the portal.');
  await audit(u.id, 'PASTORAL_REQUEST', 'PastoralCase', c.id);
  res.status(201).json({ id: c.id });
});

pastoralRoutes.post('/requests/:id/withdraw', async (req, res) => {
  const u = res.locals.user, id = String(req.params.id);
  if (!u.memberId) throw new HttpError(404, 'Request not found');
  const { count } = await prisma.pastoralCase.updateMany({ where: { id, memberId: u.memberId, status: 'REQUESTED' }, data: { status: 'CLOSED', closedAt: new Date(), closedReason: 'Withdrawn by the member' } });
  if (!count) throw new HttpError(409, 'This request can no longer be withdrawn');
  await audit(u.id, 'PASTORAL_REQUEST_WITHDRAW', 'PastoralCase', id);
  res.json({ ok: true });
});

pastoralRoutes.post('/mine/:id/reply', async (req, res) => {
  const u = res.locals.user, b = req.body ?? {};
  const c = await prisma.pastoralCase.findFirst({ where: { id: String(req.params.id), memberId: u.memberId ?? '', status: { not: 'CLOSED' }, nextVisitOn: { not: null } } });
  if (!c) throw new HttpError(404, 'No planned visit found');
  const change = b.reply === 'RESCHEDULE';
  const proposedOn = change ? dateOnly(b.proposedOn, 'New date') : null;
  if (proposedOn && proposedOn < dateOnly(todayNairobi(), 'Today')) throw new HttpError(400, 'Choose a date from today');
  await prisma.pastoralCase.update({ where: { id: c.id }, data: { visitReply: change ? 'RESCHEDULE' : 'CONFIRMED', proposedOn, visitReplyNote: opt(b.note, 300) } });
  await tell(c.assignedToId, change ? 'A member asked to move a visit. Open Pastoral care.' : 'A member confirmed a visit.');
  await audit(u.id, 'PASTORAL_VISIT_REPLY', 'PastoralCase', c.id);
  res.json({ ok: true });
});
pastoralRoutes.post('/mine/:id/feedback', async (req, res) => {
  const u = res.locals.user, rating = Number(req.body?.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new HttpError(400, 'Choose a rating from 1 to 5');
  const comment = opt(req.body?.comment, 500);
  const { count } = await prisma.pastoralCase.updateMany({ where: { id: String(req.params.id), memberId: u.memberId ?? '', status: 'CLOSED', feedbackRating: null }, data: { feedbackRating: rating, feedbackSealed: comment ? seal(comment) : null } });
  if (!count) throw new HttpError(409, 'Feedback was already sent');
  res.json({ ok: true });
});

// ----- the Clerk's register: who, what kind and who holds it. Concern text only for requests awaiting assignment -----
pastoralRoutes.get('/register', clerk, async (_req, res) => {
  const uid = res.locals.user.id, today = todayNairobi();
  const rows = await prisma.pastoralCase.findMany({ orderBy: { createdAt: 'desc' }, take: 300 });
  const access = await prisma.pastoralAccess.findMany({ where: { revokedAt: null }, select: { userId: true } });
  const names = await userNames([uid, ...access.map((a) => a.userId), ...rows.map((r) => r.assignedToId).filter(Boolean)]);
  const who = await memberNames(rows.map((r) => r.memberId));
  await audit(uid, 'PASTORAL_REGISTER_READ', 'PastoralCase');
  res.json({
    me: uid,
    trend: Array.from({ length: 6 }, (_, i) => {
      const d = new Date(`${today.slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 5 + i);
      const month = d.toISOString().slice(0, 7);
      return { label: month, value: rows.filter((r) => iso(r.openedOn)!.startsWith(month)).length };
    }),
    rating: (() => { const x = rows.flatMap((r) => (r.feedbackRating ? [r.feedbackRating] : [])); return x.length >= 3 ? (x.reduce((t, n) => t + n, 0) / x.length).toFixed(1) : 'Not enough yet'; })(),    team: [...new Set([uid, ...access.map((a) => a.userId)])].map((id) => ({ id, name: names.get(id) ?? 'Unknown' })),
    items: rows.map((r) => ({
      id: r.id, member: who.get(r.memberId) ?? 'Unknown', type: r.type, status: r.status, openedOn: iso(r.openedOn), nextVisitOn: iso(r.nextVisitOn),
      overdue: r.status !== 'CLOSED' && !!r.nextVisitOn && iso(r.nextVisitOn)! < today,
      assignedToId: r.assignedToId, carer: names.get(r.assignedToId) ?? null, openedByMe: r.createdById === uid,
      message: r.status === 'REQUESTED' && r.memberId !== res.locals.user.memberId ? unseal(r.concernSealed) : undefined,
    })),
  });
});

pastoralRoutes.post('/:id/assign', clerk, async (req, res) => {
  const uid = res.locals.user.id, id = String(req.params.id), to = String(req.body?.assignedToId ?? '');
  const c = await prisma.pastoralCase.findUnique({ where: { id } });
  if (!c || c.status === 'CLOSED') throw new HttpError(404, 'Open case not found');
  if (!to || !(await canHold(to))) throw new HttpError(400, 'Choose someone on the pastoral care access list');
  if (c.memberId === res.locals.user.memberId) throw new HttpError(403, 'Another Clerk must handle your own case');
  if ((await prisma.user.findUnique({ where: { id: to }, select: { memberId: true } }))?.memberId === c.memberId) throw new HttpError(400, 'A member cannot be their own carer');
  const request = c.status === 'REQUESTED';
  // Taking over someone else's case would expose their private notes.
  if (!request && to === uid && c.createdById !== uid && c.assignedToId !== uid) throw new HttpError(403, 'Ask the current carer to hand this case to you');
  await prisma.pastoralCase.update({ where: { id }, data: request ? { assignedToId: to, createdById: uid, status: 'OPEN' } : { assignedToId: to } });
  if (to !== uid) await tell(to, 'A pastoral care case has been assigned to you. Open Pastoral care in the portal.');
  if (request) {
    const user = await prisma.user.findFirst({ where: { memberId: c.memberId }, select: { id: true } });
    if (user) await tell(user.id, 'Your request has been received and someone has been assigned to you.');
  }
  await audit(uid, 'PASTORAL_CASE_ASSIGN', 'PastoralCase', id, { to });
  res.json({ ok: true });
});

pastoralRoutes.get('/access', clerk, async (_req, res) => {
  const rows = await prisma.pastoralAccess.findMany({ orderBy: { grantedAt: 'desc' }, take: 100 });
  const users = await prisma.user.findMany({ where: { id: { in: rows.map((r) => r.userId) } }, select: { id: true, memberId: true } });
  const members = new Map((await prisma.member.findMany({ where: { id: { in: users.flatMap((x) => (x.memberId ? [x.memberId] : [])) } }, select: { id: true, fullName: true } })).map((m) => [m.id, m.fullName]));
  const name = new Map(users.map((x) => [x.id, x.memberId ? members.get(x.memberId) ?? 'Unknown' : 'Unknown']));
  res.json(rows.map((r) => ({ ...r, person: name.get(r.userId) })));
});

pastoralRoutes.post('/access/grant', clerk, async (req, res) => {
  const user = await prisma.user.findFirst({ where: { memberId: String(req.body?.memberId ?? '') } });
  if (!user) throw new HttpError(400, 'That member has no portal account yet');
  if (await accessOf(user.id)) throw new HttpError(409, 'They already have access');
  const a = await prisma.pastoralAccess.create({ data: { userId: user.id, grantedById: res.locals.user.id } });
  await audit(res.locals.user.id, 'PASTORAL_ACCESS_GRANT', 'PastoralAccess', a.id);
  res.status(201).json(a);
});

pastoralRoutes.post('/access/:id/revoke', clerk, async (req, res) => {
  const reason = text(req.body?.reason, 'A reason', 300);
  const { count } = await prisma.pastoralAccess.updateMany({ where: { id: String(req.params.id), revokedAt: null }, data: { revokedAt: new Date(), revokeReason: reason } });
  if (!count) throw new HttpError(409, 'Already revoked');
  await audit(res.locals.user.id, 'PASTORAL_ACCESS_REVOKE', 'PastoralAccess', String(req.params.id), { reason });
  res.json({ ok: true });
});

// ----- cases: the Clerk and people on the access list, and then only the creator or the assignee -----
const gate: RequestHandler = async (_req, res, next) => {
  if (!isClerk(res.locals.user) && !(await accessOf(res.locals.user.id))) throw new HttpError(403, 'You do not have pastoral care access');
  next();
};
pastoralRoutes.use(gate);
const mine = (uid: string) => ({ status: { not: 'REQUESTED' }, OR: [{ createdById: uid }, { assignedToId: uid }] });

pastoralRoutes.get('/', async (_req, res) => {
  const uid = res.locals.user.id, today = todayNairobi();
  const rows = await prisma.pastoralCase.findMany({ where: mine(uid), orderBy: [{ status: 'asc' }, { nextVisitOn: 'asc' }], take: 200 });
  const who = new Map((await prisma.member.findMany({ where: { id: { in: rows.map((r) => r.memberId) } }, select: { id: true, fullName: true } })).map((m) => [m.id, m.fullName]));
  await audit(uid, 'PASTORAL_LIST', 'PastoralCase');
  const items = rows.map((r) => ({ id: r.id, member: who.get(r.memberId) ?? 'Unknown', type: r.type, status: r.status, openedOn: iso(r.openedOn), nextVisitOn: iso(r.nextVisitOn), overdue: r.status !== 'CLOSED' && !!r.nextVisitOn && iso(r.nextVisitOn)! < today, mineToVisit: r.assignedToId === uid }));
  const count = (xs: string[]) => Object.entries(xs.reduce<Record<string, number>>((t, x) => ({ ...t, [x]: (t[x] ?? 0) + 1 }), {})).map(([label, value]) => ({ label, value }));
  res.json({ kpis: { open: items.filter((i) => i.status !== 'CLOSED').length, overdue: items.filter((i) => i.overdue).length }, byType: count(items.map((i) => i.type)), items });
});

pastoralRoutes.post('/', clerk, async (req, res) => {
  const b = req.body ?? {}, uid = res.locals.user.id;
  const type = TYPES.find((t) => t === b.type), basis = BASES.find((t) => t === b.basis);
  if (!type || !basis) throw new HttpError(400, 'Choose the type and the basis for this case');
  const m = await prisma.member.findUnique({ where: { id: String(b.memberId ?? '') } });
  if (!m) throw new HttpError(400, 'Choose a member');
  if (m.id === res.locals.user.memberId) throw new HttpError(403, 'You cannot open your own case. Use My requests so another Clerk can assign it');
  const assignedToId = String(b.assignedToId || uid);
  if (!(await canHold(assignedToId))) throw new HttpError(400, 'The assigned person is not on the pastoral care access list');
  const c = await prisma.pastoralCase.create({
    data: { memberId: m.id, type, basis, assignedToId, createdById: uid, openedOn: dateOnly(todayNairobi(), 'Today'), nextVisitOn: b.nextVisitOn ? dateOnly(b.nextVisitOn, 'Next visit') : null, concernSealed: seal(text(b.concern, 'The concern', 2000)) },
  });
  if (assignedToId !== uid) await tell(assignedToId, 'A pastoral care case has been assigned to you. Open Pastoral care in the portal.');
  await audit(uid, 'PASTORAL_CASE_CREATE', 'PastoralCase', c.id, { type, basis });
  res.status(201).json({ id: c.id });
});

async function openCase(id: string, uid: string) {
  const c = await prisma.pastoralCase.findFirst({ where: { id, ...mine(uid) }, include: { visits: { orderBy: { visitedOn: 'desc' } } } });
  if (!c) throw new HttpError(404, 'Case not found');
  return c;
}

pastoralRoutes.get('/:id', async (req, res) => {
  const uid = res.locals.user.id;
  const c = await openCase(String(req.params.id), uid);
  await audit(uid, 'PASTORAL_CASE_READ', 'PastoralCase', c.id);
  const m = await prisma.member.findUnique({ where: { id: c.memberId }, select: { fullName: true, phone: true } });
  res.json({
    id: c.id, member: m, type: c.type, basis: c.basis, status: c.status, openedOn: iso(c.openedOn), nextVisitOn: iso(c.nextVisitOn), closedReason: c.closedReason,
    concern: unseal(c.concernSealed), visitReply: c.visitReply, proposedOn: iso(c.proposedOn), replyNote: c.visitReplyNote, feedback: c.feedbackSealed ? unseal(c.feedbackSealed) : null, rating: c.feedbackRating, visits: c.visits.map((v) => ({ id: v.id, visitedOn: iso(v.visitedOn), notes: unseal(v.notesSealed) })),
  });
});

pastoralRoutes.post('/:id/visits', async (req, res) => {
  const uid = res.locals.user.id, c = await openCase(String(req.params.id), uid);
  if (c.status === 'CLOSED') throw new HttpError(409, 'This case is closed');
  const visitedOn = dateOnly(req.body?.visitedOn ?? todayNairobi(), 'Visit date');
  const next = req.body?.nextVisitOn ? dateOnly(req.body.nextVisitOn, 'Next visit') : null;
  await prisma.$transaction([
    prisma.pastoralVisit.create({ data: { caseId: c.id, visitedOn, visitorId: uid, notesSealed: seal(text(req.body?.notes, 'Visit notes', 4000)) } }),
    prisma.pastoralCase.update({ where: { id: c.id }, data: { nextVisitOn: next, status: next ? 'FOLLOW_UP' : c.status, visitReply: null, proposedOn: null, visitReplyNote: null } }),
  ]);
  await audit(uid, 'PASTORAL_VISIT_ADD', 'PastoralCase', c.id);
  res.status(201).json({ ok: true });
});

pastoralRoutes.post('/:id/schedule', async (req, res) => {
  const uid = res.locals.user.id, c = await openCase(String(req.params.id), uid);
  if (c.status === 'CLOSED') throw new HttpError(409, 'This case is closed');
  await prisma.pastoralCase.update({ where: { id: c.id }, data: { nextVisitOn: dateOnly(req.body?.nextVisitOn, 'Visit date'), status: 'FOLLOW_UP', visitReply: null, proposedOn: null, visitReplyNote: null } });
  const user = await prisma.user.findFirst({ where: { memberId: c.memberId }, select: { id: true } });
  if (user && c.basis !== 'URGENT_WELFARE') await tell(user.id, 'A visit date has been set. Open the portal to confirm or change it.');
  await audit(uid, 'PASTORAL_VISIT_SCHEDULE', 'PastoralCase', c.id);
  res.json({ ok: true });
});

pastoralRoutes.post('/:id/close', async (req, res) => {
  const uid = res.locals.user.id, c = await openCase(String(req.params.id), uid);
  const reason = text(req.body?.reason, 'A reason', 300);
  const { count } = await prisma.pastoralCase.updateMany({ where: { id: c.id, status: { not: 'CLOSED' } }, data: { status: 'CLOSED', closedAt: new Date(), closedReason: reason, nextVisitOn: null } });
  if (!count) throw new HttpError(409, 'Already closed');
  await audit(uid, 'PASTORAL_CASE_CLOSE', 'PastoralCase', c.id);
  res.json({ ok: true });
});
