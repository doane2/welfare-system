import { createHmac, randomUUID } from 'crypto';
import { Router } from 'express';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { env } from '../../config/env';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { HttpError } from '../../middleware/errorHandler';
import { inNairobi, opt, signedIn, text } from '../../lib/guards';
import { drawTable } from '../../lib/pdfTable';

export const eventRoutes = Router();
eventRoutes.use(...signedIn);
const manages = (u: any) => u.roles.some((r: any) => r.role === 'CHURCH_CLERK' || r.role === 'CHURCH_ADMIN');
const officer = (u: any) => { if (!manages(u)) throw new HttpError(403, 'Not allowed'); };
const open = { cellId: null, departmentId: null };
const HOUR = 36e5;
const endOf = (e: { startsAt: Date; endsAt: Date | null }) => e.endsAt ?? new Date(+e.startsAt + 2 * HOUR);
const codeFor = (id: string) => createHmac('sha256', env.jwtSecret).update(`checkin:${id}`).digest('hex').slice(0, 20);
const namesOf = async (ids: string[]) => new Map((await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true } })).map((p) => [p.id, p.fullName]));
async function openEvent(id: string) {
  const e = await prisma.event.findFirst({ where: { id, ...open } });
  if (!e) throw new HttpError(404, 'Event not found');
  return e;
}
async function tell(title: string, body: string) {
  const users = await prisma.user.findMany({ where: { status: 'ACTIVE' }, select: { id: true } });
  await prisma.notification.createMany({ data: users.map((x) => ({ userId: x.id, title, body, status: 'SENT' as const, sentAt: new Date() })) });
}

eventRoutes.get('/', async (_req, res) => {
  const u = res.locals.user, manage = manages(u);
  const events = await prisma.event.findMany({ where: { ...open, startsAt: { gte: new Date(Date.now() - 90 * 24 * HOUR) } }, orderBy: { startsAt: 'asc' }, take: 500 });
  const where = { eventId: { in: events.map((e) => e.id) } };
  const [regs, kids] = await Promise.all([prisma.eventRegistration.findMany({ where }), prisma.eventChild.findMany({ where })]);
  const names = await namesOf(manage ? regs.map((r) => r.userId) : []);
  res.json({ manage, events: events.map((e) => {
    const a = regs.filter((r) => r.eventId === e.id), c = kids.filter((k) => k.eventId === e.id);
    return { ...e, adults: a.length, children: c.length, mine: a.some((r) => r.userId === u.id),
      myChildren: c.filter((k) => k.parentUserId === u.id).map((k) => ({ name: k.childName, age: k.age })),
      attendees: manage ? a.map((r) => ({ id: r.id, attended: r.attended, name: names.get(r.userId) ?? 'Unknown' })) : [],
      childList: manage ? c.map((k) => ({ id: k.id, attended: k.attended, name: k.childName })) : [] };
  }) });
});

eventRoutes.get('/household', async (_req, res) => {
  const id = res.locals.user.memberId;
  const me = id ? await prisma.member.findUnique({ where: { id }, select: { householdId: true } }) : null;
  if (!me?.householdId) return void res.json([]);
  const rows = await prisma.member.findMany({ where: { householdId: me.householdId, id: { not: id }, status: { notIn: ['TRANSFERRED', 'DECEASED'] }, dateOfBirth: { not: null } }, select: { fullName: true, dateOfBirth: true } });
  res.json(rows.map((m) => ({ name: m.fullName, age: Math.floor((Date.now() - +m.dateOfBirth!) / (365.25 * 24 * HOUR)) })).filter((m) => m.age < 18));
});

function slots(start: Date, repeat: string, times: number) {
  return Array.from({ length: times }, (_, i) => {
    if (repeat === 'WEEKLY') return new Date(+start + i * 7 * 24 * HOUR);
    const d = new Date(+start + 3 * HOUR), y = d.getUTCFullYear(), m = d.getUTCMonth() + i;
    const day = Math.min(d.getUTCDate(), new Date(Date.UTC(y, m + 1, 0)).getUTCDate());
    return new Date(Date.UTC(y, m, day, d.getUTCHours(), d.getUTCMinutes()) - 3 * HOUR);
  });
}
async function clashes(venue: string, start: Date, end: Date, skip: string) {
  const events = await prisma.event.findMany({ where: { id: { not: skip }, cancelledAt: null, venue: { equals: venue, mode: 'insensitive' }, startsAt: { lt: end, gt: new Date(+start - 48 * HOUR) } } });
  const booked = await prisma.booking.findMany({ where: { status: 'CONFIRMED', startsAt: { lt: end }, endsAt: { gt: start }, resource: { name: { equals: venue, mode: 'insensitive' } } } });
  return [...events.filter((e) => endOf(e) > start), ...booked].map((x) => `${x.title} (${x.startsAt.toLocaleString('en-GB', { timeZone: 'Africa/Nairobi', dateStyle: 'medium', timeStyle: 'short' })})`);
}

const PREP: [string, number][] = [['Confirm venue and equipment', 7], ['Announce the event', 5], ['Confirm volunteers and duties', 3], ['Print the attendance list', 1]];
async function prepTasks(userId: string, events: { id: string; title: string; startsAt: Date; childrenAllowed: boolean }[]) {
  const data = events.flatMap((e) => [...PREP, ...(e.childrenAllowed ? [['Arrange child supervision', 3] as [string, number]] : [])].map(([step, days]) => ({
    title: `${step}: ${e.title}`.slice(0, 200), assigneeId: userId, entity: 'Event', entityId: e.id,
    dueAt: new Date(Math.max(+e.startsAt - days * 24 * HOUR, Date.now() + HOUR)),
  })));
  await prisma.task.createMany({ data });
}
async function shiftTasks(eventId: string, by: number) {
  if (!by) return;
  const tasks = await prisma.task.findMany({ where: { entity: 'Event', entityId: eventId, completedAt: null, dueAt: { not: null } } });
  await prisma.$transaction(tasks.map((t) => prisma.task.update({ where: { id: t.id }, data: { dueAt: new Date(+t.dueAt! + by) } })));
}
async function save(req: any, res: any) {
  const u = res.locals.user, b = req.body ?? {}, id = req.params.id ? String(req.params.id) : '';
  officer(u);
  const capacity = b.capacity ? Number(b.capacity) : null;
  if (capacity !== null && (!Number.isInteger(capacity) || capacity < 1)) throw new HttpError(400, 'Capacity must be a whole number');
  const startsAt = inNairobi(b.startsAt, 'Start');
  const endsAt = b.endsAt ? inNairobi(b.endsAt, 'End') : new Date(+startsAt + 2 * HOUR);
  if (endsAt <= startsAt) throw new HttpError(400, 'The event must end after it starts');
  const repeat = !id && ['WEEKLY', 'MONTHLY'].includes(b.repeat) ? b.repeat : '';
  const times = repeat ? Number(b.times) : 1;
  if (!Number.isInteger(times) || times < 1 || times > 52) throw new HttpError(400, 'Repeat between 1 and 52 times');
  const data = { title: text(b.title, 'Title', 160), description: opt(b.description, 1000), venue: opt(b.venue, 160), category: opt(b.category, 40) ?? 'GENERAL', childrenAllowed: !!b.childrenAllowed, capacity };
  const closes = b.registerBy ? inNairobi(b.registerBy, 'Register by') : null;
  if (closes && closes > startsAt) throw new HttpError(400, 'Registration must close before the event starts');
  const lead = closes ? +startsAt - +closes : null;
  const length = +endsAt - +startsAt;
  const when = (repeat ? slots(startsAt, repeat, times) : [startsAt]).map((s) => ({ startsAt: s, endsAt: new Date(+s + length), registrationClosesAt: lead === null ? null : new Date(+s - lead) }));
  if (data.venue && !b.force) {
    const found: string[] = [];
    for (const w of when) found.push(...await clashes(data.venue, w.startsAt, w.endsAt, id));
    if (found.length) return void res.json({ clashes: found.slice(0, 8) });
  }
  const before = id ? await openEvent(id) : null;
  const seriesId = when.length > 1 ? randomUUID() : null;
  const saved = id
    ? [await prisma.event.update({ where: { id }, data: { ...data, ...when[0] } })]
    : await prisma.$transaction(when.map((w) => prisma.event.create({ data: { ...data, ...w, seriesId, createdById: u.id } })));
  await audit(u.id, id ? 'EVENT_EDIT' : 'EVENT_CREATE', 'Event', saved[0].id, { occurrences: saved.length });
  if (before) await shiftTasks(before.id, +startsAt - +before.startsAt);
  else if (b.prepTasks) await prepTasks(u.id, saved.slice(0, 4));
  await tell(id ? 'Event updated' : 'New event', data.title);
  res.json({ ok: true });
}
eventRoutes.post('/', save);
eventRoutes.post('/:id/edit', save);
eventRoutes.post('/:id/cancel', async (req, res) => {
  officer(res.locals.user);
  const e = await openEvent(String(req.params.id));
  const list = req.body?.series && e.seriesId
    ? await prisma.event.findMany({ where: { seriesId: e.seriesId, cancelledAt: null, startsAt: { gte: e.startsAt } } })
    : e.cancelledAt ? [] : [e];
  if (!list.length) throw new HttpError(409, 'Already cancelled');
  await prisma.$transaction(list.map((x) => prisma.event.update({ where: { id: x.id }, data: { cancelledAt: new Date(), title: `Cancelled: ${x.title}` } })));
  await prisma.task.deleteMany({ where: { entity: 'Event', entityId: { in: list.map((x) => x.id) }, completedAt: null } });
  await audit(res.locals.user.id, 'EVENT_CANCEL', 'Event', e.id, { occurrences: list.length });
  await tell('Event cancelled', e.title);
  res.json({ ok: true });
});

eventRoutes.post('/:id/register', async (req, res) => {
  const u = res.locals.user, id = String(req.params.id), b = req.body ?? {};
  const children = Array.isArray(b.children) ? b.children.slice(0, 15) : null;
  await prisma.$transaction(async (db) => {
    await db.$queryRaw`SELECT "id" FROM ecosystem."Event" WHERE "id" = ${id} FOR UPDATE`;
    const e = await db.event.findFirst({ where: { id, ...open, cancelledAt: null, startsAt: { gt: new Date() } } });
    if (!e) throw new HttpError(409, 'Registration is closed');
    const shut = !!e.registrationClosesAt && e.registrationClosesAt < new Date();
    const tooLate = () => new HttpError(409, 'The registration deadline has passed');
    const used = (await db.eventRegistration.count({ where: { eventId: id } })) + (await db.eventChild.count({ where: { eventId: id } }));
    const full = (extra: number) => { if (e.capacity && extra > 0 && used + extra > e.capacity) throw new HttpError(409, 'Not enough places left'); };
    if (children) {
      if (!e.childrenAllowed) throw new HttpError(409, 'This event does not take children');
      if (children.length && !b.consent) throw new HttpError(400, 'Parental consent is required');
      const mine = { eventId: id, parentUserId: u.id };
      const before = await db.eventChild.findMany({ where: mine });
      const rows = new Map<string, { eventId: string; parentUserId: string; childName: string; age: number | null; attended: boolean }>();
      for (const c of children) {
        const childName = text(c?.name, 'Child name', 100), age = c?.age ? Number(c.age) : null;
        if (age !== null && (!Number.isInteger(age) || age < 0 || age > 17)) throw new HttpError(400, 'Child age must be 0 to 17');
        rows.set(childName.toLowerCase(), { ...mine, childName, age, attended: before.some((x) => x.childName === childName && x.attended) });
      }
      if (shut && [...rows.values()].some((r) => !before.some((x) => x.childName === r.childName))) throw tooLate();
      full(rows.size - before.length);
      await db.eventChild.deleteMany({ where: mine });
      await db.eventChild.createMany({ data: [...rows.values()] });
    } else {
      const key = { eventId_userId: { eventId: id, userId: u.id } };
      if (await db.eventRegistration.findUnique({ where: key })) await db.eventRegistration.delete({ where: key });
      else { if (shut) throw tooLate(); full(1); await db.eventRegistration.create({ data: { eventId: id, userId: u.id } }); }
    }
    await audit(u.id, 'EVENT_REGISTRATION', 'Event', id, undefined, db);
  });
  res.json({ ok: true });
});

// ----- check-in -----
eventRoutes.get('/:id/qr', async (req, res) => {
  officer(res.locals.user);
  const e = await openEvent(String(req.params.id));
  const site = String(req.query.site ?? '');
  if (!/^https?:\/\/[^/?#]+$/.test(site)) throw new HttpError(400, 'Invalid site');
  const url = `${site}/check-in?event=${e.id}&code=${codeFor(e.id)}`;
  res.json({ url, image: await QRCode.toDataURL(url, { width: 320, margin: 2 }) });
});
eventRoutes.post('/:id/checkin', async (req, res) => {
  const u = res.locals.user, e = await openEvent(String(req.params.id));
  if (req.body?.code !== codeFor(e.id)) throw new HttpError(403, 'Invalid check-in code');
  const now = Date.now();
  if (e.cancelledAt || now < +e.startsAt - 2 * HOUR || now > +endOf(e) + 2 * HOUR) throw new HttpError(409, 'Check-in is not open for this event');
  await prisma.eventRegistration.upsert({ where: { eventId_userId: { eventId: e.id, userId: u.id } }, create: { eventId: e.id, userId: u.id, attended: true }, update: { attended: true } });
  const kids = await prisma.eventChild.updateMany({ where: { eventId: e.id, parentUserId: u.id }, data: { attended: true } });
  await audit(u.id, 'EVENT_CHECKIN', 'Event', e.id);
  res.json({ title: e.title, children: kids.count });
});
eventRoutes.post('/child/:childId/attended', async (req, res) => {
  officer(res.locals.user);
  const k = await prisma.eventChild.findUniqueOrThrow({ where: { id: String(req.params.childId) } });
  await prisma.eventChild.update({ where: { id: k.id }, data: { attended: !k.attended } });
  await audit(res.locals.user.id, 'EVENT_ATTENDANCE', 'Event', k.eventId);
  res.json({ ok: true });
});

// ----- phone calendar -----
const stamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, '');
const esc = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\n');
function ics(res: any, list: any[]) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Crater SDA//Events//EN'];
  for (const e of list) lines.push('BEGIN:VEVENT', `UID:${e.id}@crater`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(e.startsAt)}`, `DTEND:${stamp(endOf(e))}`, `SUMMARY:${esc(e.title)}`, `LOCATION:${esc(e.venue ?? '')}`, `DESCRIPTION:${esc(e.description ?? '')}`, `STATUS:${e.cancelledAt ? 'CANCELLED' : 'CONFIRMED'}`, 'END:VEVENT');
  lines.push('END:VCALENDAR');
  res.set({ 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'attachment; filename="crater-events.ics"' }).send(lines.join('\r\n'));
}
eventRoutes.get('/feed.ics', async (_req, res) => ics(res, await prisma.event.findMany({ where: { ...open, startsAt: { gte: new Date() } }, orderBy: { startsAt: 'asc' }, take: 500 })));
eventRoutes.get('/:id/event.ics', async (req, res) => ics(res, [await openEvent(String(req.params.id))]));

eventRoutes.get('/:id/list.pdf', async (req, res) => {
  officer(res.locals.user);
  const e = await openEvent(String(req.params.id));
  const [a, c] = await Promise.all([prisma.eventRegistration.findMany({ where: { eventId: e.id } }), prisma.eventChild.findMany({ where: { eventId: e.id } })]);
  const names = await namesOf([...a.map((r) => r.userId), ...c.map((k) => k.parentUserId)]);
  const yes = (v: boolean) => (v ? 'Yes' : '');
  const rows = [...a.map((r) => [names.get(r.userId) ?? 'Unknown', 'Adult', '', '', yes(r.attended)]), ...c.map((k) => [k.childName, 'Child', String(k.age ?? ''), names.get(k.parentUserId) ?? 'Unknown', yes(k.attended)])];
  const doc = new PDFDocument({ size: 'A4', margins: { top: 40, left: 36, right: 36, bottom: 130 } });
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="event-list.pdf"' });
  doc.pipe(res);
  doc.fontSize(14).text(e.title).fontSize(9).text(`Confidential. ${a.length} adults, ${c.length} children, ${rows.length} total.`).moveDown();
  if (rows.length) drawTable(doc, [{ title: 'Name', width: 180 }, { title: 'Type', width: 50 }, { title: 'Age', width: 35 }, { title: 'Parent', width: 180 }, { title: 'Present', width: 60 }], rows);
  await audit(res.locals.user.id, 'EVENT_EXPORT', 'Event', e.id);
  doc.end();
});

// ----- attachments for events and assets -----
const MAGIC: Record<string, string> = { 'application/pdf': '25504446', 'image/png': '89504e47', 'image/jpeg': 'ffd8ff' };
async function allowed(u: any, entity: string, id: string, write = false) {
  if (!['Event', 'Asset'].includes(entity)) throw new HttpError(404, 'Not found');
  if (write || entity === 'Asset') officer(u);
  else if (!manages(u)) await openEvent(id);
}
eventRoutes.get('/files/:entity/:id', async (req, res) => {
  const entity = String(req.params.entity), entityId = String(req.params.id);
  await allowed(res.locals.user, entity, entityId);
  res.json(await prisma.document.findMany({ where: { entity, entityId }, select: { id: true, title: true }, orderBy: { createdAt: 'asc' } }));
});
eventRoutes.post('/files/:entity/:id', async (req, res) => {
  const u = res.locals.user, entity = String(req.params.entity), entityId = String(req.params.id), b = req.body ?? {};
  await allowed(u, entity, entityId, true);
  const data = new Uint8Array(Buffer.from(String(b.data ?? ''), 'base64'));
  const magic = MAGIC[String(b.mimeType)];
  if (!magic || data.length > 2_500_000 || !Buffer.from(data.slice(0, 4)).toString('hex').startsWith(magic)) throw new HttpError(400, 'Use a PDF, PNG or JPEG file under 2.5 MB');
  if (await prisma.document.count({ where: { entity, entityId } }) >= 5) throw new HttpError(409, 'Up to 5 files per record');
  await prisma.document.create({ data: { title: String(b.name ?? 'attachment').slice(0, 120), entity, entityId, fileKey: 'database', data, mimeType: b.mimeType, sizeBytes: data.length, uploadedById: u.id } });
  await audit(u.id, 'FILE_ADD', entity, entityId);
  res.json({ ok: true });
});
async function fileOf(id: string) {
  const d = await prisma.document.findFirst({ where: { id, entity: { in: ['Event', 'Asset'] } } });
  if (!d?.data || !d.entity || !d.entityId) throw new HttpError(404, 'File not found');
  return d;
}
eventRoutes.get('/file/:fileId', async (req, res) => {
  const d = await fileOf(String(req.params.fileId));
  await allowed(res.locals.user, d.entity!, d.entityId!);
  res.locals.raw = true;
  res.attachment(d.title).type(d.mimeType).send(Buffer.from(d.data!));
});
eventRoutes.post('/file/:fileId/delete', async (req, res) => {
  const d = await fileOf(String(req.params.fileId));
  await allowed(res.locals.user, d.entity!, d.entityId!, true);
  await prisma.document.delete({ where: { id: d.id } });
  await audit(res.locals.user.id, 'FILE_DELETE', d.entity!, d.entityId!);
  res.json({ ok: true });
});