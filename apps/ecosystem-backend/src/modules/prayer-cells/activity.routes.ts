import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { authenticate, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';

export const activityRoutes = Router();
activityRoutes.use(authenticate, requireRole('CELL_LEADER', 'CELL_SECRETARY'));
activityRoutes.param('cellId', (_req, res, next, cellId) => {
  const mine = res.locals.user.roles.some((r: any) => r.cellId === cellId && r.role.startsWith('CELL_'));
  if (!mine) return next(new HttpError(403, 'Not your cell'));
  if (_req.method === 'GET') return next();
  prisma.prayerCell.findUnique({ where: { id: String(cellId) } })
    .then((c) => next(c?.status === 'ACTIVE' ? undefined : new HttpError(409, 'This cell is not active')), next);
});

const day = (v: unknown) => {
  const s = String(v ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) throw new HttpError(400, 'Choose a date');
  return new Date(s);
};
const required = (v: unknown, what: string) => {
  const s = String(v ?? '').trim();
  if (!s) throw new HttpError(400, `${what} is required`);
  return s;
};

activityRoutes.get('/:cellId', async (req, res) => {
  const cellId = String(req.params.cellId);
  res.json({
    activities: await prisma.cellActivity.findMany({
      where: { cellId }, orderBy: { heldOn: 'desc' }, take: 20, include: { attendance: { select: { status: true } } },
    }),
    visitors: await prisma.visitor.findMany({ where: { cellId }, orderBy: { visitedOn: 'desc' }, take: 50 }),
  });
});

activityRoutes.post('/:cellId/meetings', async (req, res) => {
  const cellId = String(req.params.cellId);
  const present = new Set<string>(Array.isArray(req.body?.presentIds) ? req.body.presentIds : []);
  const members = await prisma.cellMembership.findMany({ where: { cellId, leftAt: null }, select: { memberId: true } });
  const made = await prisma.cellActivity.create({
    data: {
      cellId, title: required(req.body?.title, 'Title'), heldOn: day(req.body?.heldOn), recordedById: res.locals.user.id,
      attendance: { create: members.map((m) => ({ memberId: m.memberId, status: present.has(m.memberId) ? 'PRESENT' as const : 'ABSENT' as const })) },
    },
  });
  await audit(res.locals.user.id, 'ATTENDANCE_RECORD', 'CellActivity', made.id);
  res.status(201).json(made);
});

activityRoutes.post('/:cellId/visitors', async (req, res) => {
  const b = req.body ?? {};
  const made = await prisma.visitor.create({
    data: {
      cellId: String(req.params.cellId), fullName: required(b.fullName, 'Name'),
      phone: String(b.phone ?? '').trim() || null, visitedOn: day(b.visitedOn), consentToContact: !!b.consent,
    },
  });
  await audit(res.locals.user.id, 'VISITOR_ADD', 'Visitor', made.id);
  res.status(201).json(made);
});

activityRoutes.post('/:cellId/visitors/:id/follow-up', async (req, res) => {
  const { count } = await prisma.visitor.updateMany({
    where: { id: String(req.params.id), cellId: String(req.params.cellId), consentToContact: true },
    data: { followUpNotes: required(req.body?.notes, 'A note'), followedUpAt: new Date() },
  });
  if (!count) throw new HttpError(400, 'This visitor did not agree to be contacted');
  await audit(res.locals.user.id, 'VISITOR_FOLLOW_UP', 'Visitor', String(req.params.id));
  res.json({ ok: true });
});