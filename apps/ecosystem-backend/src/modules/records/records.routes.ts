import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { authenticate, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';

export const recordRoutes = Router();
recordRoutes.use(authenticate, requireRole('CHURCH_ADMIN', 'CHURCH_CLERK', 'TREASURER', 'CELL_LEADER', 'CELL_SECRETARY', 'DEPARTMENT_LEADER', 'COMMITTEE_MEMBER', 'BOARD_MEMBER', 'MEMBER'));
const manages = (u: any) => u.roles.some((r: any) => ['CHURCH_CLERK', 'CHURCH_ADMIN'].includes(r.role));
const officer = (u: any) => { if (!manages(u)) throw new HttpError(403, 'Not allowed'); };
const text = (v: unknown) => String(v ?? '').trim().slice(0, 300);
const CONDITIONS = ['GOOD', 'NEEDS_REPAIR', 'BROKEN'];
const open = { cellId: null, departmentId: null };

recordRoutes.get('/', async (_req, res) => {
  const u = res.locals.user, manage = manages(u);
  const events = await prisma.event.findMany({ where: { ...open, startsAt: { gte: new Date(Date.now() - 7 * 864e5) } }, orderBy: { startsAt: 'asc' }, take: 50 });
  const regs = await prisma.eventRegistration.findMany({ where: { eventId: { in: events.map((e) => e.id) } } });
  const people = manage ? await prisma.user.findMany({ where: { id: { in: regs.map((r) => r.userId) } }, select: { id: true, fullName: true } }) : [];
  res.json({
    manage,
    events: events.map((e) => {
      const list = regs.filter((r) => r.eventId === e.id);
      return { ...e, count: list.length, mine: list.some((r) => r.userId === u.id), attendees: manage ? list.map((r) => ({ id: r.id, attended: r.attended, name: people.find((p) => p.id === r.userId)?.fullName ?? 'Unknown' })) : [] };
    }),
    cells: manage ? await prisma.prayerCell.findMany({ where: { status: 'ACTIVE' }, select: { id: true, name: true } }) : [],
    visitors: manage ? await prisma.visitor.findMany({ include: { cell: { select: { name: true } } }, orderBy: { visitedOn: 'desc' }, take: 200 }) : [],
    assets: manage ? await prisma.asset.findMany({ where: { retiredAt: null }, orderBy: { name: 'asc' } }) : [],
  });
});

recordRoutes.post('/registrations/:id/attended', async (req, res) => {
  officer(res.locals.user);
  const r = await prisma.eventRegistration.findUniqueOrThrow({ where: { id: String(req.params.id) } });
  await prisma.eventRegistration.update({ where: { id: r.id }, data: { attended: !r.attended } });
  await audit(res.locals.user.id, 'EVENT_ATTENDANCE', 'Event', r.eventId);
  res.json({ ok: true });
});

recordRoutes.post('/visitors', async (req, res) => {
  const u = res.locals.user, b = req.body ?? {};
  officer(u);
  const visitedOn = new Date(String(b.visitedOn));
  if (!text(b.fullName) || !b.cellId || Number.isNaN(+visitedOn)) throw new HttpError(400, 'Name, cell and date are required');
  const v = await prisma.visitor.create({ data: { cellId: String(b.cellId), fullName: text(b.fullName), phone: text(b.phone) || null, visitedOn, consentToContact: !!b.consent } });
  await audit(u.id, 'VISITOR_ADD', 'Visitor', v.id);
  res.json(v);
});
recordRoutes.post('/visitors/:id/follow-up', async (req, res) => {
  const u = res.locals.user, notes = text(req.body?.notes);
  officer(u);
  if (!notes) throw new HttpError(400, 'Write a note');
  const { count } = await prisma.visitor.updateMany({ where: { id: String(req.params.id), consentToContact: true }, data: { followUpNotes: notes, followedUpAt: new Date() } });
  if (!count) throw new HttpError(400, 'This visitor did not agree to be contacted');
  await audit(u.id, 'VISITOR_FOLLOW_UP', 'Visitor', String(req.params.id));
  res.json({ ok: true });
});

recordRoutes.post('/assets', async (req, res) => {
  const u = res.locals.user, b = req.body ?? {};
  officer(u);
  const quantity = Number(b.quantity);
  if (!text(b.name) || !Number.isInteger(quantity) || quantity < 1) throw new HttpError(400, 'Name and quantity are required');
  const a = await prisma.asset.create({ data: { name: text(b.name), location: text(b.location) || null, quantity } });
  await audit(u.id, 'ASSET_ADD', 'Asset', a.id);
  res.json(a);
});
recordRoutes.post('/assets/:id', async (req, res) => {
  const u = res.locals.user, b = req.body ?? {};
  officer(u);
  if (!b.retire && !CONDITIONS.includes(b.condition)) throw new HttpError(400, 'Choose a condition');
  await prisma.asset.update({ where: { id: String(req.params.id) }, data: b.retire ? { retiredAt: new Date() } : { condition: b.condition } });
  await audit(u.id, b.retire ? 'ASSET_RETIRE' : 'ASSET_CONDITION', 'Asset', String(req.params.id));
  res.json({ ok: true });
});