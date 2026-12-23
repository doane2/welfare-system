import { Router } from 'express';
import PDFDocument from 'pdfkit';
import { drawTable } from '../../lib/pdfTable';
import { tell, tellClerks } from '../../lib/inbox';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { HttpError } from '../../middleware/errorHandler';
import { dateOnly, inNairobi, opt, signedIn, staff, text, todayNairobi } from '../../lib/guards';

export const bookingRoutes = Router();
bookingRoutes.use(...signedIn);
const managers = staff('CHURCH_CLERK', 'CHURCH_ADMIN');
const canBook = (u: any) => u.roles.some((r: any) => r.role !== 'MEMBER');
const isManager = (u: any) => u.roles.some((r: any) => r.role === 'CHURCH_CLERK' || r.role === 'CHURCH_ADMIN');

bookingRoutes.get('/resources', async (_req, res) => { res.json(await prisma.resource.findMany({ where: { isActive: true }, orderBy: [{ kind: 'asc' }, { name: 'asc' }] })); });
bookingRoutes.post('/resources', managers, async (req, res) => {
  const b = req.body ?? {}, kind = b.kind === 'EQUIPMENT' ? 'EQUIPMENT' : 'VENUE';
  const quantity = kind === 'EQUIPMENT' ? Number(b.quantity ?? 1) : 1;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 500) throw new HttpError(400, 'Quantity must be a whole number');
  try {
    const r = await prisma.resource.create({ data: { name: text(b.name, 'Name', 120), kind, quantity, capacity: b.capacity ? Number(b.capacity) || null : null, location: opt(b.location, 160), notes: opt(b.notes, 300) } });
    await audit(res.locals.user.id, 'RESOURCE_CREATE', 'Resource', r.id);
    res.status(201).json(r);
  } catch (e: any) { if (e?.code === 'P2002') throw new HttpError(409, 'A resource with that name exists'); throw e; }
});

bookingRoutes.get('/week', async (req, res) => {
  const base = req.query.start ? dateOnly(req.query.start, 'Start') : dateOnly(todayNairobi(), 'Today');
  const monday = new Date(+base - ((base.getUTCDay() + 6) % 7) * 864e5);
  const from = new Date(+monday - 3 * 36e5), to = new Date(+monday + 7 * 864e5 - 3 * 36e5);
  const rows = await prisma.booking.findMany({ where: { status: 'CONFIRMED', startsAt: { lt: to }, endsAt: { gt: from } }, include: { resource: { select: { name: true, kind: true } } }, orderBy: { startsAt: 'asc' } });
  res.json({ weekStart: monday.toISOString().slice(0, 10), canBook: canBook(res.locals.user), items: rows.map((b) => ({ id: b.id, title: b.title, resource: b.resource.name, kind: b.resource.kind, resourceId: b.resourceId, startsAt: b.startsAt, endsAt: b.endsAt, quantity: b.quantity, mine: b.bookedById === res.locals.user.id })) });
});

const dayTime = (d: Date) => d.toLocaleString('en-GB', { timeZone: 'Africa/Nairobi', dateStyle: 'medium', timeStyle: 'short' });
async function free(db: any, resourceId: string, startsAt: Date, endsAt: Date, qty: number) {
  await db.$queryRaw`SELECT "id" FROM ecosystem."Resource" WHERE "id" = ${resourceId} FOR UPDATE`;
  const r = await db.resource.findUnique({ where: { id: resourceId } });
  if (!r || !r.isActive) throw new HttpError(400, 'Choose a resource');
  if (!Number.isInteger(qty) || qty < 1) throw new HttpError(400, 'Quantity must be a whole number');
  const overlap = await db.booking.findMany({ where: { resourceId, status: 'CONFIRMED', startsAt: { lt: endsAt }, endsAt: { gt: startsAt } } });
  if (r.kind === 'VENUE' && overlap.length) throw new HttpError(409, `${r.name} is already booked on ${dayTime(startsAt)}`);
  const used = overlap.reduce((n: number, x: any) => n + x.quantity, 0);
  if (r.kind === 'EQUIPMENT' && used + qty > r.quantity) throw new HttpError(409, `Only ${Math.max(r.quantity - used, 0)} of ${r.name} left on ${dayTime(startsAt)}`);
  return r;
}

bookingRoutes.post('/', async (req, res) => {
  const u = res.locals.user, b = req.body ?? {}, direct = canBook(u);
  const first = inNairobi(b.startsAt, 'Start'), last = inNairobi(b.endsAt, 'End');
  if (last <= first) throw new HttpError(400, 'The booking must end after it starts');
  if (+last - +first > 12 * 36e5) throw new HttpError(400, 'A booking can be at most 12 hours');
  if (first < new Date(Date.now() - 5 * 60_000)) throw new HttpError(400, 'The start time has passed');
  const weeks = direct ? Number(b.weeks || 1) : 1;
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > 12) throw new HttpError(400, 'Repeat between 1 and 12 weeks');
  if (!direct && await prisma.booking.count({ where: { bookedById: u.id, status: 'REQUESTED' } }) >= 5) throw new HttpError(409, 'You already have 5 requests waiting');
  const title = text(b.title, 'Title', 160), resourceId = String(b.resourceId ?? ''), qty = Number(b.quantity || 1);
  await prisma.$transaction(async (db) => {
    for (let n = 0; n < weeks; n++) {
      const startsAt = new Date(+first + n * 7 * 864e5), endsAt = new Date(+last + n * 7 * 864e5);
      const r = await free(db, resourceId, startsAt, endsAt, qty);
      const row = await db.booking.create({ data: { resourceId, title, startsAt, endsAt, quantity: r.kind === 'EQUIPMENT' ? qty : 1, bookedById: u.id, status: direct ? 'CONFIRMED' : 'REQUESTED', cellId: direct ? opt(b.cellId, 80) : null, departmentId: direct ? opt(b.departmentId, 80) : null } });
      await audit(u.id, direct ? 'BOOKING_CREATE' : 'BOOKING_REQUEST', 'Booking', row.id, { resourceId }, db);
    }
  });
  if (!direct) await tellClerks('Booking request', `${title}, ${dayTime(first)}`);
  res.status(201).json({ ok: true });
});

bookingRoutes.get('/requests', async (_req, res) => {
  const u = res.locals.user, mgr = isManager(u);
  const rows = await prisma.booking.findMany({ where: mgr ? { status: 'REQUESTED' } : { bookedById: u.id, endsAt: { gt: new Date() }, status: { in: ['REQUESTED', 'CONFIRMED', 'DECLINED'] } }, include: { resource: { select: { name: true } } }, orderBy: { startsAt: 'asc' }, take: 100 });
  res.json({ canDecide: mgr, items: rows.map((x) => ({ id: x.id, title: x.title, resource: x.resource.name, startsAt: x.startsAt, endsAt: x.endsAt, status: x.status, reason: x.cancelReason })) });
});
bookingRoutes.post('/:id/decide', managers, async (req, res) => {
  const id = String(req.params.id), approve = req.body?.decision === 'APPROVE';
  if (!approve && req.body?.decision !== 'DECLINE') throw new HttpError(400, 'Choose approve or decline');
  const reason = approve ? null : text(req.body?.reason, 'A reason', 300);
  const row = await prisma.$transaction(async (db) => {
    const x = await db.booking.findUnique({ where: { id } });
    if (!x) throw new HttpError(404, 'Booking not found');
    if (approve) await free(db, x.resourceId, x.startsAt, x.endsAt, x.quantity);
    const { count } = await db.booking.updateMany({ where: { id, status: 'REQUESTED' }, data: { status: approve ? 'CONFIRMED' : 'DECLINED', cancelReason: reason } });
    if (!count) throw new HttpError(409, 'This request was already answered');
    await audit(res.locals.user.id, approve ? 'BOOKING_APPROVE' : 'BOOKING_DECLINE', 'Booking', id, undefined, db);
    return x;
  });
  await tell([row.bookedById], approve ? 'Booking approved' : 'Booking declined', `${row.title}, ${dayTime(row.startsAt)}${reason ? `. ${reason}` : ''}`);
  res.json({ ok: true });
});

async function monthRows(value: unknown) {
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(value)) ? String(value) : todayNairobi().slice(0, 7);
  const [y, m] = month.split('-').map(Number);
  const from = new Date(`${month}-01T00:00:00+03:00`), to = new Date(Date.UTC(y, m, 1) - 3 * 36e5);
  const rows = await prisma.booking.findMany({ where: { status: 'CONFIRMED', startsAt: { gte: from, lt: to } }, include: { resource: { select: { name: true } } }, orderBy: { startsAt: 'asc' } });
  return { month, rows };
}
bookingRoutes.get('/range', async (req, res) => {
  const { rows } = await monthRows(req.query.month);
  res.json(rows.map((x) => ({ id: x.id, title: x.title, resource: x.resource.name, startsAt: x.startsAt })));
});
bookingRoutes.get('/pdf', async (req, res) => {
  const { month, rows } = await monthRows(req.query.month);
  const doc = new PDFDocument({ size: 'A4', margin: 40 });
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="bookings-${month}.pdf"` });
  doc.pipe(res);
  doc.fontSize(14).text(`Venue and resource bookings, ${month}`).moveDown();
  if (rows.length) drawTable(doc, [{ title: 'Starts', width: 120 }, { title: 'Ends', width: 120 }, { title: 'Resource', width: 110 }, { title: 'Purpose', width: 160 }], rows.map((x) => [dayTime(x.startsAt), dayTime(x.endsAt), x.resource.name, x.title]));
  else doc.fontSize(10).text('No bookings this month.');
  doc.end();
});
bookingRoutes.post('/:id/cancel', async (req, res) => {
  const u = res.locals.user, id = String(req.params.id), reason = text(req.body?.reason, 'A reason', 300);
  const b = await prisma.booking.findUnique({ where: { id } });
  if (!b || (b.bookedById !== u.id && !isManager(u))) throw new HttpError(404, 'Booking not found');
  const { count } = await prisma.booking.updateMany({ where: { id, status: { in: ['CONFIRMED', 'REQUESTED'] } }, data: { status: 'CANCELLED', cancelReason: reason, cancelledById: u.id } });
  if (!count) throw new HttpError(409, 'Already cancelled');
  await audit(u.id, 'BOOKING_CANCEL', 'Booking', id, { reason });
  res.json({ ok: true });
});
