import { Router } from 'express';
import PDFDocument from 'pdfkit';
import { drawTable } from '../../lib/pdfTable';
import { tellClerks } from '../../lib/inbox';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { HttpError } from '../../middleware/errorHandler';
import { dateOnly, has, iso, opt, signedIn, staff, text, todayNairobi } from '../../lib/guards';
import { messageMember } from '../../services/messenger';
import { niceDay } from '../../services/messages';

export const rosterRoutes = Router();
rosterRoutes.use(...signedIn);
const managers = staff('CHURCH_CLERK', 'CHURCH_ADMIN');
const LIVE = ['ASSIGNED', 'CONFIRMED'];
const dup = (e: any) => e?.code === 'P2002';

async function tell(assignmentId: string) {
  const a = await prisma.dutyAssignment.findUnique({ where: { id: assignmentId }, include: { service: true, dutyType: true } });
  if (!a || a.service.status !== 'PUBLISHED') return;
  await messageMember(a.memberId, 'duty_assigned', { duty: a.dutyType.name, date: niceDay(a.service.serviceDate) }, { related: ['DutyAssignment', a.id], once: true });
  await prisma.dutyAssignment.update({ where: { id: a.id }, data: { notifiedAt: new Date() } });
}

rosterRoutes.get('/duty-types', async (_req, res) => { res.json(await prisma.dutyType.findMany({ where: { isActive: true }, orderBy: { sortOrder: 'asc' } })); });
rosterRoutes.post('/duty-types', managers, async (req, res) => {
  try { res.status(201).json(await prisma.dutyType.create({ data: { name: text(req.body?.name, 'Name', 80), isRequired: !!req.body?.isRequired, sortOrder: 50 } })); }
  catch (e) { if (dup(e)) throw new HttpError(409, 'That duty already exists'); throw e; }
});

rosterRoutes.get('/services', async (req, res) => {
  const mgr = has(res.locals.user, 'CHURCH_CLERK', 'CHURCH_ADMIN');
  const from = req.query.from ? dateOnly(req.query.from, 'From') : dateOnly(todayNairobi(), 'Today');
  const to = new Date(+from + 60 * 864e5);
  const services = await prisma.dutyService.findMany({
    where: { serviceDate: { gte: from, lte: to }, ...(mgr ? {} : { status: 'PUBLISHED' }) }, orderBy: { serviceDate: 'asc' },
    include: { assignments: { where: { status: { not: 'REMOVED' } }, include: { dutyType: true } } },
  });
  const who = new Map((await prisma.member.findMany({ where: { id: { in: services.flatMap((s) => s.assignments.map((a) => a.memberId)) } }, select: { id: true, fullName: true } })).map((m) => [m.id, m.fullName]));
  res.json({ canManage: mgr, services: services.map((s) => ({ ...s, serviceDate: iso(s.serviceDate), assignments: s.assignments.map((a) => ({ id: a.id, duty: a.dutyType.name, dutyTypeId: a.dutyTypeId, memberId: a.memberId, member: who.get(a.memberId) ?? 'Unknown', status: a.status, declineReason: mgr ? a.declineReason : undefined, swapNote: mgr ? a.swapNote : undefined })) })) });
});

rosterRoutes.post('/services', managers, async (req, res) => {
  try {
    const s = await prisma.dutyService.create({ data: { serviceDate: dateOnly(req.body?.serviceDate, 'Service date'), title: opt(req.body?.title, 120), notes: opt(req.body?.notes, 500), createdById: res.locals.user.id } });
    await audit(res.locals.user.id, 'DUTY_SERVICE_CREATE', 'DutyService', s.id);
    res.status(201).json(s);
  } catch (e) { if (dup(e)) throw new HttpError(409, 'A programme already exists for that date'); throw e; }
});

rosterRoutes.post('/services/:id/assign', managers, async (req, res) => {
  const id = String(req.params.id), dutyTypeId = String(req.body?.dutyTypeId ?? ''), memberId = String(req.body?.memberId ?? '');
  const s = await prisma.dutyService.findUnique({ where: { id } });
  if (!s || s.status === 'CANCELLED') throw new HttpError(409, 'This programme is cancelled or missing');
  const [m, d] = await Promise.all([prisma.member.findUnique({ where: { id: memberId } }), prisma.dutyType.findUnique({ where: { id: dutyTypeId } })]);
  if (!m || m.status !== 'ACTIVE') throw new HttpError(400, 'Choose an active member');
  if (!d || !d.isActive) throw new HttpError(400, 'Choose a duty');
  const away = await prisma.unavailability.findFirst({ where: { memberId, fromDate: { lte: s.serviceDate }, toDate: { gte: s.serviceDate } } });
  if (away) throw new HttpError(409, 'That member is unavailable on this date');
  const other = await prisma.dutyAssignment.findFirst({ where: { serviceId: id, memberId, dutyTypeId: { not: dutyTypeId }, status: { in: LIVE } }, include: { dutyType: true } });
  if (other && !req.body?.force) return void res.json({ warning: `This member is already on ${other.dutyType.name} that day.` });
  const existing = await prisma.dutyAssignment.findFirst({ where: { serviceId: id, dutyTypeId, memberId } });
  if (existing && LIVE.includes(existing.status)) throw new HttpError(409, 'That member already has this duty');
  const a = existing
    ? await prisma.dutyAssignment.update({ where: { id: existing.id }, data: { status: 'ASSIGNED', declineReason: null, remindedAt: null } })
    : await prisma.dutyAssignment.create({ data: { serviceId: id, dutyTypeId, memberId } });
  await audit(res.locals.user.id, 'DUTY_ASSIGN', 'DutyAssignment', a.id);
  tell(a.id).catch((e) => console.error(e.message));
  res.status(201).json(a);
});

rosterRoutes.post('/assignments/:id/remove', managers, async (req, res) => {
  const { count } = await prisma.dutyAssignment.updateMany({ where: { id: String(req.params.id), status: { not: 'REMOVED' } }, data: { status: 'REMOVED' } });
  if (!count) throw new HttpError(409, 'Already removed');
  await audit(res.locals.user.id, 'DUTY_REMOVE', 'DutyAssignment', String(req.params.id));
  res.json({ ok: true });
});

rosterRoutes.post('/services/:id/publish', managers, async (req, res) => {
  const id = String(req.params.id);
  const { count } = await prisma.dutyService.updateMany({ where: { id, status: 'DRAFT' }, data: { status: 'PUBLISHED' } });
  if (!count) throw new HttpError(409, 'Only a draft can be published');
  await audit(res.locals.user.id, 'DUTY_SERVICE_PUBLISH', 'DutyService', id);
  const pending = await prisma.dutyAssignment.findMany({ where: { serviceId: id, status: { in: LIVE }, notifiedAt: null }, select: { id: true } });
  (async () => { for (const a of pending) await tell(a.id); })().catch((e) => console.error(e.message));
  res.json({ ok: true, notified: pending.length });
});

rosterRoutes.post('/services/:id/cancel', managers, async (req, res) => {
  const { count } = await prisma.dutyService.updateMany({ where: { id: String(req.params.id), status: { not: 'CANCELLED' } }, data: { status: 'CANCELLED' } });
  if (!count) throw new HttpError(409, 'Already cancelled');
  await audit(res.locals.user.id, 'DUTY_SERVICE_CANCEL', 'DutyService', String(req.params.id));
  res.json({ ok: true });
});

rosterRoutes.get('/mine', async (_req, res) => {
  const memberId = res.locals.user.memberId;
  if (!memberId) return void res.json([]);
  const rows = await prisma.dutyAssignment.findMany({
    where: { memberId, status: { in: LIVE }, service: { status: 'PUBLISHED', serviceDate: { gte: dateOnly(todayNairobi(), 'Today') } } },
    include: { service: true, dutyType: true }, orderBy: { service: { serviceDate: 'asc' } },
  });
  res.json(rows.map((a) => ({ id: a.id, duty: a.dutyType.name, date: iso(a.service.serviceDate), title: a.service.title, status: a.status })));
});

rosterRoutes.post('/assignments/:id/respond', async (req, res) => {
  const id = String(req.params.id), memberId = res.locals.user.memberId;
  const status = req.body?.response === 'CONFIRM' ? 'CONFIRMED' : req.body?.response === 'DECLINE' ? 'DECLINED' : null;
  if (!status) throw new HttpError(400, 'Choose confirm or decline');
  const reason = status === 'DECLINED' ? text(req.body?.reason, 'A reason', 300) : null;
  const a = await prisma.dutyAssignment.findUnique({ where: { id }, include: { service: true } });
  if (!a || !memberId || a.memberId !== memberId) throw new HttpError(404, 'Duty not found');
  if (a.service.serviceDate < dateOnly(todayNairobi(), 'Today')) throw new HttpError(409, 'That date has passed');
  const { count } = await prisma.dutyAssignment.updateMany({ where: { id, status: { in: LIVE } }, data: { status, declineReason: reason, swapNote: null } });
  if (!count) throw new HttpError(409, 'This duty can no longer be answered');
  await audit(res.locals.user.id, `DUTY_${status}`, 'DutyAssignment', id);
  if (status === 'DECLINED') await tellClerks('Duty declined', `A member declined a duty: ${reason}`);
  res.json({ ok: true });
});

rosterRoutes.get('/stats', managers, async (_req, res) => {
  const today = dateOnly(todayNairobi(), 'Today');
  const [required, upcoming, recent] = await Promise.all([
    prisma.dutyType.findMany({ where: { isActive: true, isRequired: true } }),
    prisma.dutyService.findMany({ where: { serviceDate: { gte: today }, status: { not: 'CANCELLED' } }, orderBy: { serviceDate: 'asc' }, take: 10, include: { assignments: { where: { status: { in: LIVE } } } } }),
    prisma.dutyAssignment.findMany({ where: { status: { in: [...LIVE, 'DECLINED'] }, service: { serviceDate: { gte: new Date(+today - 90 * 864e5) } } }, select: { memberId: true, status: true } }),
  ]);
  const coverage = upcoming.map((s) => {
    const have = new Set(s.assignments.map((a) => a.dutyTypeId));
    const missing = required.filter((r) => !have.has(r.id)).map((r) => r.name);
    return { label: niceDay(s.serviceDate), value: required.length ? Math.round((100 * (required.length - missing.length)) / required.length) : 100, missing };
  });
  const load = new Map<string, number>();
  for (const r of recent) if (r.status !== 'DECLINED') load.set(r.memberId, (load.get(r.memberId) ?? 0) + 1);
  const top = [...load].sort((a, b) => b[1] - a[1]).slice(0, 12);
  const names = new Map((await prisma.member.findMany({ where: { id: { in: top.map((t) => t[0]) } }, select: { id: true, fullName: true } })).map((m) => [m.id, m.fullName.split(' ')[0]]));
  const responses = ['CONFIRMED', 'ASSIGNED', 'DECLINED'].map((s) => ({ label: s.toLowerCase(), value: recent.filter((r) => r.status === s).length }));
  res.json({ coverage, fairness: top.map(([id, value]) => ({ label: names.get(id) ?? '?', value })), responses });
});

rosterRoutes.post('/assignments/:id/swap', async (req, res) => {
  const id = String(req.params.id), memberId = res.locals.user.memberId, reason = text(req.body?.reason, 'A reason', 300);
  const a = await prisma.dutyAssignment.findUnique({ where: { id }, include: { service: true, dutyType: true } });
  if (!a || !memberId || a.memberId !== memberId || !LIVE.includes(a.status)) throw new HttpError(404, 'Duty not found');
  if (a.service.serviceDate < dateOnly(todayNairobi(), 'Today')) throw new HttpError(409, 'That date has passed');
  await prisma.dutyAssignment.update({ where: { id }, data: { swapNote: reason } });
  await audit(res.locals.user.id, 'DUTY_SWAP_REQUEST', 'DutyAssignment', id);
  await tellClerks('Duty swap requested', `${a.dutyType.name} on ${niceDay(a.service.serviceDate)}: ${reason}`);
  res.json({ ok: true });
});
rosterRoutes.get('/unavailable', async (_req, res) => {
  const u = res.locals.user, mgr = has(u, 'CHURCH_CLERK', 'CHURCH_ADMIN');
  const rows = await prisma.unavailability.findMany({ where: { toDate: { gte: dateOnly(todayNairobi(), 'Today') }, ...(mgr ? {} : { memberId: u.memberId ?? '' }) }, orderBy: { fromDate: 'asc' } });
  const names = new Map((await prisma.member.findMany({ where: { id: { in: rows.map((x) => x.memberId) } }, select: { id: true, fullName: true } })).map((m) => [m.id, m.fullName]));
  res.json(rows.map((x) => ({ id: x.id, member: names.get(x.memberId) ?? 'Unknown', from: iso(x.fromDate), to: iso(x.toDate), reason: x.reason })));
});
rosterRoutes.post('/unavailable', async (req, res) => {
  const memberId = res.locals.user.memberId;
  if (!memberId) throw new HttpError(400, 'Your account is not linked to a member record');
  const fromDate = dateOnly(req.body?.from, 'From'), toDate = dateOnly(req.body?.to, 'To');
  if (toDate < fromDate) throw new HttpError(400, 'The end date is before the start date');
  await prisma.unavailability.create({ data: { memberId, fromDate, toDate, reason: opt(req.body?.reason, 300) } });
  res.json({ ok: true });
});
rosterRoutes.post('/unavailable/:id/delete', async (req, res) => {
  const u = res.locals.user;
  const { count } = await prisma.unavailability.deleteMany({ where: { id: String(req.params.id), ...(has(u, 'CHURCH_CLERK', 'CHURCH_ADMIN') ? {} : { memberId: u.memberId ?? '' }) } });
  if (!count) throw new HttpError(404, 'Not found');
  res.json({ ok: true });
});
rosterRoutes.get('/pdf', async (_req, res) => {
  const mgr = has(res.locals.user, 'CHURCH_CLERK', 'CHURCH_ADMIN');
  const services = await prisma.dutyService.findMany({
    where: { serviceDate: { gte: dateOnly(todayNairobi(), 'Today') }, status: mgr ? { not: 'CANCELLED' } : 'PUBLISHED' }, orderBy: { serviceDate: 'asc' }, take: 12,
    include: { assignments: { where: { status: { in: LIVE } }, include: { dutyType: true } } },
  });
  const names = new Map((await prisma.member.findMany({ where: { id: { in: services.flatMap((s) => s.assignments.map((a) => a.memberId)) } }, select: { id: true, fullName: true } })).map((m) => [m.id, m.fullName]));
  const rows = services.flatMap((s) => s.assignments.map((a) => [niceDay(s.serviceDate), a.dutyType.name, names.get(a.memberId) ?? 'Unknown', a.status.toLowerCase()]));
  const doc = new PDFDocument({ size: 'A4', margin: 40 });
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="duty-roster.pdf"' });
  doc.pipe(res);
  doc.fontSize(14).text('Duty roster').moveDown();
  if (rows.length) drawTable(doc, [{ title: 'Date', width: 100 }, { title: 'Duty', width: 150 }, { title: 'Member', width: 180 }, { title: 'Status', width: 80 }], rows);
  else doc.fontSize(10).text('No duties scheduled.');
  doc.end();
});
