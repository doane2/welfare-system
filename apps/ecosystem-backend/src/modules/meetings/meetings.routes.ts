import { Router } from 'express';
import PDFDocument from 'pdfkit';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { authenticate, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';
import { notify } from '../../services/notify';
import { drawTable } from '../../lib/pdfTable';
import { inBoardOrder } from '../board/board.lib';

export const meetingRoutes = Router();
meetingRoutes.use(authenticate, requireRole('CHURCH_CLERK', 'BOARD_MEMBER'));
const clerk = requireRole('CHURCH_CLERK');
const include = { committee: true, attendance: true, agendaItems: true, resolutions: { orderBy: { reference: 'asc' as const } } };
const has = (u: any, ...r: string[]) => u.roles.some((x: any) => r.includes(x.role));
const text = (v: unknown, max = 2000) => String(v ?? '').trim().slice(0, max);
const when = (d: Date) => d.toLocaleString('en-GB', { timeZone: 'Africa/Nairobi', dateStyle: 'full', timeStyle: 'short' });
const startTime = (v: unknown) => {
  const d = new Date(`${text(v, 16)}:00+03:00`);
  if (Number.isNaN(d.getTime())) throw new HttpError(400, 'Choose a date and time');
  return d;
};
const scope = (u: any): any => has(u, 'CHURCH_CLERK', 'CHURCH_ADMIN') ? {} : {
  OR: [
    ...(has(u, 'BOARD_MEMBER') ? [{ committee: { type: 'CHURCH_BOARD' } }] : []),
    { committeeId: { in: u.roles.filter((r: any) => r.role === 'COMMITTEE_MEMBER' && r.committeeId).map((r: any) => r.committeeId) } },
  ],
};

async function expected(c: { id: string; type: string }) {
  const roles = await prisma.roleAssignment.findMany({
    where: { revokedAt: null, OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }], ...(c.type === 'CHURCH_BOARD' ? { role: 'BOARD_MEMBER' } : { role: 'COMMITTEE_MEMBER', committeeId: c.id }) },
    include: { user: { select: { id: true, fullName: true, email: true, phone: true } } },
  });
  const people = [...new Map(roles.map((r) => [r.user.id, r.user])).values()];
  return c.type === 'CHURCH_BOARD' ? inBoardOrder(people, (p) => p.id) : people;
}
async function load(u: any, id: string) {
  const m = await prisma.meeting.findFirst({ where: { AND: [{ id }, scope(u)] }, include });
  if (!m) throw new HttpError(404, 'Meeting not found');
  return m;
}
async function inState(u: any, id: string, ...states: string[]) {
  const m = await load(u, id);
  if (!states.includes(m.status)) throw new HttpError(409, 'That step is not available for this meeting now');
  return m;
}
export async function tell(m: { committee: { id: string; type: string; name: string }; title: string; startsAt: Date; venue: string | null }, what: string) {
  const message = `Crater SDA ${m.committee.name}: ${what}. ${m.title}, ${when(m.startsAt)}${m.venue ? `, ${m.venue}` : ''}.`;
  const people = await expected(m.committee);
  await prisma.notification.createMany({ data: people.map((p) => ({ userId: p.id, title: 'Meeting notice', body: message, status: 'SENT' as const, sentAt: new Date() })) });
  for (const p of people) notify(p, 'Meeting notice', message, undefined, { respectPrefs: true, userId: p.id }).catch((e) => console.error(e.message));
}

meetingRoutes.get('/', async (_req, res) => {
  const u = res.locals.user, manage = has(u, 'CHURCH_CLERK');
  const list = await prisma.meeting.findMany({ where: scope(u), include, orderBy: { startsAt: 'desc' }, take: 100 });
  res.json({
    canManage: manage,
    committees: manage ? await prisma.committee.findMany({ where: { archivedAt: null }, select: { id: true, name: true }, orderBy: { name: 'asc' } }) : [],
    meetings: await Promise.all(list.map(async (m) => ({
      ...m, minutesText: manage || m.status === 'CLOSED' ? m.minutesText : null,
      people: (await expected(m.committee)).map((p) => ({ id: p.id, fullName: p.fullName })),
    }))),
  });
});
meetingRoutes.post('/', clerk, async (req, res) => {
  const b = req.body ?? {};
  if (!text(b.title)) throw new HttpError(400, 'Give the meeting a title');
  const m = await prisma.meeting.create({ data: { committeeId: String(b.committeeId), title: text(b.title, 200), startsAt: startTime(b.startsAt), venue: text(b.venue, 200) || null, createdById: res.locals.user.id }, include: { committee: true } });
  await audit(res.locals.user.id, 'MEETING_CREATE', 'Meeting', m.id);
  await tell(m, 'a meeting has been scheduled');
  res.json({ ok: true });
});
meetingRoutes.post('/quorum/:committeeId', clerk, async (req, res) => {
  const quorum = Number(req.body?.quorum) || null;
  if (quorum !== null && (!Number.isInteger(quorum) || quorum < 1)) throw new HttpError(400, 'Enter a whole number');
  await prisma.committee.update({ where: { id: String(req.params.committeeId) }, data: { quorum } });
  await audit(res.locals.user.id, 'QUORUM_SET', 'Committee', String(req.params.committeeId), { quorum });
  res.json({ ok: true });
});
meetingRoutes.post('/resolutions/:id', clerk, async (req, res) => {
  const id = String(req.params.id), status = req.body?.status, note = text(req.body?.note);
  if (!['OPEN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'].includes(status) || !note) throw new HttpError(400, 'Status and note are required');
  await prisma.resolution.update({ where: { id }, data: { status, completedAt: status === 'COMPLETED' ? new Date() : null, updates: { create: { note, byId: res.locals.user.id } } } });
  await audit(res.locals.user.id, 'RESOLUTION_UPDATE', 'Resolution', id, { status });
  res.json({ ok: true });
});
meetingRoutes.post('/:id/reschedule', clerk, async (req, res) => {
  const m = await inState(res.locals.user, String(req.params.id), 'SCHEDULED');
  const data = { startsAt: startTime(req.body?.startsAt), venue: text(req.body?.venue, 200) || m.venue };
  await prisma.meeting.update({ where: { id: m.id }, data });
  await audit(res.locals.user.id, 'MEETING_RESCHEDULE', 'Meeting', m.id);
  await tell({ ...m, ...data }, 'the meeting has moved');
  res.json({ ok: true });
});
meetingRoutes.post('/:id/remind', clerk, async (req, res) => {
  await tell(await inState(res.locals.user, String(req.params.id), 'SCHEDULED'), 'reminder');
  res.json({ ok: true });
});
meetingRoutes.post('/:id/cancel', clerk, async (req, res) => {
  const m = await inState(res.locals.user, String(req.params.id), 'SCHEDULED');
  const reason = text(req.body?.reason, 300);
  if (!reason) throw new HttpError(400, 'A reason is required');
  await prisma.$transaction([
    prisma.agendaItem.updateMany({ where: { meetingId: m.id, status: 'SCHEDULED' }, data: { meetingId: null } }),
    prisma.meeting.update({ where: { id: m.id }, data: { status: 'CANCELLED' } }),
  ]);
  await audit(res.locals.user.id, 'MEETING_CANCEL', 'Meeting', m.id, { reason });
  await tell(m, `cancelled (${reason})`);
  res.json({ ok: true });
});
meetingRoutes.post('/:id/agenda', clerk, async (req, res) => {
  const m = await inState(res.locals.user, String(req.params.id), 'SCHEDULED', 'IN_PROGRESS');
  if (!text(req.body?.title)) throw new HttpError(400, 'Title required');
  await prisma.agendaItem.create({ data: { committeeId: m.committeeId, meetingId: m.id, title: text(req.body.title, 200), background: text(req.body.background) || null, status: 'SCHEDULED', submittedById: res.locals.user.id } });
  await audit(res.locals.user.id, 'MEETING_AGENDA_ADD', 'Meeting', m.id);
  res.json({ ok: true });
});
meetingRoutes.post('/:id/open', clerk, async (req, res) => {
  const m = await inState(res.locals.user, String(req.params.id), 'SCHEDULED');
  await prisma.meeting.update({ where: { id: m.id }, data: { status: 'IN_PROGRESS' } });
  await audit(res.locals.user.id, 'MEETING_OPEN', 'Meeting', m.id);
  res.json({ ok: true });
});
meetingRoutes.post('/:id/attendance', clerk, async (req, res) => {
  const m = await inState(res.locals.user, String(req.params.id), 'IN_PROGRESS');
  const { userId, status } = req.body ?? {};
  if (!['PRESENT', 'ABSENT', 'APOLOGY'].includes(status) || !(await expected(m.committee)).some((p) => p.id === userId)) throw new HttpError(400, 'Invalid attendance entry');
  await prisma.meetingAttendance.upsert({ where: { meetingId_userId: { meetingId: m.id, userId } }, create: { meetingId: m.id, userId, status }, update: { status } });
  await audit(res.locals.user.id, 'MEETING_ATTENDANCE', 'Meeting', m.id, { userId, status });
  res.json({ ok: true });
});
meetingRoutes.post('/:id/minutes', clerk, async (req, res) => {
  const m = await inState(res.locals.user, String(req.params.id), 'IN_PROGRESS');
  await prisma.meeting.update({ where: { id: m.id }, data: { minutesText: text(req.body?.minutesText, 50_000) } });
  await audit(res.locals.user.id, 'MINUTES_SAVE', 'Meeting', m.id);
  res.json({ ok: true });
});
meetingRoutes.post('/:id/resolutions', clerk, async (req, res) => {
  const m = await inState(res.locals.user, String(req.params.id), 'IN_PROGRESS');
  const what = text(req.body?.text), present = m.attendance.filter((a) => a.status === 'PRESENT').length;
  if (!what) throw new HttpError(400, 'Write the resolution');
  if (m.committee.quorum && present < m.committee.quorum) throw new HttpError(409, `No quorum: ${present} present, ${m.committee.quorum} needed`);
  const year = new Date().getFullYear(), key = `RES-${year}`;
  await prisma.$transaction(async (db) => {
    const seq = await db.sequence.upsert({ where: { key }, create: { key, value: 1 }, update: { value: { increment: 1 } } });
    const r = await db.resolution.create({ data: { reference: `${key}-${String(seq.value).padStart(4, '0')}`, meetingId: m.id, text: what, assignee: text(req.body?.assignee, 200) || null, dueOn: req.body?.dueOn ? new Date(req.body.dueOn) : null } });
    await audit(res.locals.user.id, 'RESOLUTION_ADD', 'Resolution', r.id, undefined, db);
  });
  res.json({ ok: true });
});
meetingRoutes.post('/:id/close', clerk, async (req, res) => {
  const m = await inState(res.locals.user, String(req.params.id), 'IN_PROGRESS');
  if (!m.attendance.length || !m.minutesText?.trim()) throw new HttpError(400, 'Record attendance and save the minutes first');
  if (m.agendaItems.some((i) => i.status === 'SCHEDULED')) throw new HttpError(409, 'Decide or defer every agenda item first');
  const unmarked = (await expected(m.committee)).filter((p) => !m.attendance.some((a) => a.userId === p.id));
  await prisma.$transaction([
    prisma.meetingAttendance.createMany({ data: unmarked.map((p) => ({ meetingId: m.id, userId: p.id, status: 'ABSENT' as const })) }),
    prisma.meeting.update({ where: { id: m.id }, data: { status: 'CLOSED', closedAt: new Date() } }),
  ]);
  await audit(res.locals.user.id, 'MEETING_CLOSE', 'Meeting', m.id);
  res.json({ ok: true });
});

function pdf(res: any, file: string, title: string) {
  const doc = new PDFDocument({ size: 'A4', margins: { top: 50, left: 50, right: 50, bottom: 130 } });
  res.type('application/pdf').attachment(file);
  doc.pipe(res);
  doc.fillColor('#14324A').fontSize(16).text('Crater SDA Church').fillColor('#1F6F6B').fontSize(12).text(title).moveDown().fillColor('#14324A').fontSize(10);
  return doc;
}
const finish = (doc: any) => doc.end();
const due = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : 'not set');

meetingRoutes.get('/resolutions.pdf', async (_req, res) => {
  const rows = await prisma.resolution.findMany({ where: { meeting: scope(res.locals.user) }, include: { meeting: { include: { committee: true } } }, orderBy: { reference: 'asc' } });
  const doc = pdf(res, 'resolutions.pdf', 'Resolution register');
  drawTable(doc, [
    { title: 'Reference', width: 85 }, { title: 'Committee', width: 80 }, { title: 'Resolution', width: 170 },
    { title: 'Owner', width: 60 }, { title: 'Due', width: 55 }, { title: 'Status', width: 45 },
  ], rows.map((r) => [r.reference, r.meeting.committee.name, r.text, r.assignee ?? 'unassigned', due(r.dueOn), r.status.toLowerCase().replace('_', ' ')]));
  finish(doc);
});
meetingRoutes.get('/:id/:kind', async (req, res, next) => {
  const kind = String(req.params.kind);
  if (!['pdf', 'agenda.pdf', 'attendance.pdf'].includes(kind)) return next();
  const u = res.locals.user, m = await load(u, String(req.params.id));
  if (kind !== 'agenda.pdf' && m.status !== 'CLOSED' && !has(u, 'CHURCH_CLERK')) throw new HttpError(403, 'Available after the meeting is closed');
  const people = await prisma.user.findMany({ where: { id: { in: m.attendance.map((a) => a.userId) } }, select: { id: true, fullName: true } });
  const name = kind === 'pdf' ? 'Minutes' : kind === 'agenda.pdf' ? 'Agenda' : 'Attendance register';
  const doc = pdf(res, `${name.toLowerCase().replace(' ', '-')}.pdf`, `${name}: ${m.committee.name}, ${m.title}${kind === 'pdf' && m.status !== 'CLOSED' ? ' (DRAFT)' : ''}`);
  doc.text(`${when(m.startsAt)}, ${m.venue ?? 'venue not stated'}`).moveDown();
  if (kind !== 'agenda.pdf') {
    const present = m.attendance.filter((a) => a.status === 'PRESENT').length;
    doc.text(`Present: ${present} of ${m.attendance.length}. Quorum: ${m.committee.quorum ? `${m.committee.quorum}, ${present >= m.committee.quorum ? 'met' : 'not met'}` : 'not set'}`).moveDown(0.5);
    drawTable(doc, [{ title: 'Name', width: 355 }, { title: 'Attendance', width: 140 }],
      (m.committee.type === 'CHURCH_BOARD' ? await inBoardOrder(m.attendance, (a) => a.userId) : m.attendance).map((a) => [people.find((p) => p.id === a.userId)?.fullName ?? 'Unknown', a.status.toLowerCase()]));
  }
  if (kind !== 'attendance.pdf') {
    doc.moveDown().fontSize(12).text('Agenda').fontSize(10);
    m.agendaItems.forEach((i, n) => {
      doc.text(`${n + 1}. ${i.title}`);
      if (i.background) doc.text(`   ${i.background}`);
      if (kind === 'pdf' && i.boardDecision) doc.text(`   Decision: ${i.boardDecision} (for ${i.votesFor ?? '-'}, against ${i.votesAgainst ?? '-'}, abstained ${i.votesAbstain ?? '-'})`);
    });
  }
  if (kind === 'pdf') {
    doc.moveDown().fontSize(12).text('Minutes').fontSize(10).text(m.minutesText ?? '').moveDown().fontSize(12).text('Resolutions').fontSize(10);
    if (m.resolutions.length) drawTable(doc, [
      { title: 'Reference', width: 90 }, { title: 'Resolution', width: 240 }, { title: 'Owner', width: 100 }, { title: 'Due', width: 65 },
    ], m.resolutions.map((r) => [r.reference, r.text, r.assignee ?? 'unassigned', due(r.dueOn)]));
  }
  finish(doc);
});