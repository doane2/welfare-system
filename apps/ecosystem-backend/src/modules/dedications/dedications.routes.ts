import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { HttpError } from '../../middleware/errorHandler';
import { dateOnly, iso, nextSeq, opt, pad, phone254, signedIn, staff, text, todayNairobi } from '../../lib/guards';
import { messageMember } from '../../services/messenger';
import { notify } from '../../services/notify';

export const dedicationRoutes = Router();
dedicationRoutes.use(...signedIn);
const clerk = staff('CHURCH_CLERK');

type Row = NonNullable<Awaited<ReturnType<typeof prisma.childDedication.findFirst>>>;
const pretty = (d?: Date | null) => (d ? d.toLocaleDateString('en-GB', { timeZone: 'UTC', dateStyle: 'long' }) : '');
const optDate = (v: unknown, what: string) => (String(v ?? '').trim() ? dateOnly(v, what) : null);
const today = () => dateOnly(todayNairobi(), 'Today');
const gender = (v: unknown) => {
  const s = String(v ?? '').trim();
  if (!s) return null;
  if (!['Male', 'Female'].includes(s)) throw new HttpError(400, 'Choose a gender from the list');
  return s;
};
const shape = (r: Row) => ({ ...r, childDob: iso(r.childDob), preferredOn: iso(r.preferredOn), scheduledOn: iso(r.scheduledOn) });

function wording(r: Row) {
  const date = pretty(r.scheduledOn), at = r.place ? ` at ${r.place}` : '';
  switch (r.status) {
    case 'APPROVED': return `Crater SDA: the dedication of ${r.childName} is set for ${date}${at}. We look forward to dedicating your child to the Lord.`;
    case 'COMPLETED': return `Crater SDA: we thank God with you. ${r.childName} was dedicated to the Lord${date ? ` on ${date}` : ''}. May God bless your family.`;
    case 'REJECTED': return `Crater SDA: your child dedication request ${r.requestNo} for ${r.childName} was not approved${r.decisionNote ? `: ${r.decisionNote}` : ''}. Please speak to the Church Clerk.`;
    case 'CANCELLED': return `Crater SDA: the dedication of ${r.childName} (${r.requestNo}) was cancelled${r.decisionNote ? `: ${r.decisionNote}` : ''}. Please speak to the Church Clerk.`;
    default: return '';
  }
}

/** Tells the family by portal alert, SMS and email (a member), or by SMS and email to the guardian (a visitor). */
async function tell(r: Row) {
  const body = wording(r);
  if (!body) return;
  const subject = 'Child dedication update';
  if (r.memberId) {
    const u = await prisma.user.findUnique({ where: { memberId: r.memberId }, select: { id: true } });
    if (u) await prisma.notification.create({ data: { userId: u.id, title: subject, body, status: 'SENT', sentAt: new Date() } });
    await messageMember(r.memberId, 'dedication_update', {}, { essential: true, text: body, subject, related: ['ChildDedication', r.id] });
  } else if (r.guardianPhone || r.guardianEmail) {
    await notify({ email: r.guardianEmail, phone: r.guardianPhone }, subject, body);
  }
}
const later = (r: Row) => { tell(r).catch((e) => console.error('Dedication message failed:', e.message)); };

// ----- Members -----
dedicationRoutes.get('/mine', async (_req, res) => {
  const id = res.locals.user.memberId;
  if (!id) return void res.json({ canRequest: false, items: [] });
  const rows = await prisma.childDedication.findMany({ where: { memberId: id }, orderBy: { createdAt: 'desc' }, take: 30 });
  res.json({ canRequest: true, items: rows.map(shape) });
});

dedicationRoutes.post('/request', async (req, res) => {
  const u = res.locals.user, b = req.body ?? {};
  if (!u.memberId) throw new HttpError(400, 'No member record is linked to this account');
  const childName = text(b.childName, 'The child name', 120);
  const childDob = dateOnly(b.childDob, 'The child date of birth');
  if (childDob > new Date()) throw new HttpError(400, 'The date of birth cannot be in the future');
  const preferredOn = optDate(b.preferredOn, 'The preferred date');
  if (preferredOn && preferredOn < today()) throw new HttpError(400, 'The preferred date cannot be in the past');
  if (await prisma.childDedication.count({ where: { memberId: u.memberId, status: { in: ['REQUESTED', 'APPROVED'] } } }) >= 5)
    throw new HttpError(409, 'You already have open requests. Wait for the Church Clerk to reply');
  const r = await prisma.$transaction(async (db) => {
    const no = await nextSeq(db, 'DEDICATION');
    return db.childDedication.create({
      data: {
        requestNo: `DD-${pad(no)}`, memberId: u.memberId, childName, childDob, childGender: gender(b.childGender),
        fatherName: opt(b.fatherName, 120), motherName: opt(b.motherName, 120), preferredOn, notes: opt(b.notes, 500), bySelf: true,
      },
    });
  });
  await audit(u.id, 'DEDICATION_REQUEST', 'ChildDedication', r.id);
  // An in-app alert for every active Church Clerk. The portal also polls the count, so the alert shows within seconds.
  const clerks = await prisma.user.findMany({ where: { status: 'ACTIVE', roles: { some: { role: 'CHURCH_CLERK', revokedAt: null } } }, select: { id: true } });
  if (clerks.length) {
    await prisma.notification.createMany({
      data: clerks.map((c) => ({ userId: c.id, title: 'New child dedication request', body: `${r.requestNo}: ${r.childName}`, status: 'SENT' as const, sentAt: new Date() })),
    });
  }
  res.status(201).json(shape(r));
});

// ----- Church Clerk -----
dedicationRoutes.get('/alerts', clerk, async (_req, res) => {
  res.json({ pending: await prisma.childDedication.count({ where: { status: 'REQUESTED' } }) });
});

dedicationRoutes.get('/', clerk, async (_req, res) => {
  const rows = await prisma.childDedication.findMany({ orderBy: { createdAt: 'desc' }, take: 300 });
  await audit(res.locals.user.id, 'DEDICATIONS_READ', 'ChildDedication');
  const ids = [...new Set(rows.flatMap((r) => (r.memberId ? [r.memberId] : [])))];
  const who = new Map((await prisma.member.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true, membershipNo: true, phone: true } })).map((m) => [m.id, m]));
  res.json({ items: rows.map((r) => ({ ...shape(r), parent: r.memberId ? who.get(r.memberId) ?? null : null })) });
});

dedicationRoutes.post('/record', clerk, async (req, res) => {
  const by = res.locals.user.id, b = req.body ?? {};
  const memberId = opt(b.memberId, 60);
  let guardianName: string | null = null, guardianPhone: string | null = null, guardianEmail: string | null = null;
  if (memberId) {
    if (!(await prisma.member.findUnique({ where: { id: memberId } }))) throw new HttpError(400, 'Choose a member');
  } else {
    guardianName = text(b.guardianName, 'The parent or guardian name', 120);
    guardianPhone = opt(b.guardianPhone, 20) ? phone254(b.guardianPhone) : null;
    guardianEmail = opt(b.guardianEmail, 200)?.toLowerCase() ?? null;
    if (guardianEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guardianEmail)) throw new HttpError(400, 'Enter a valid email address');
  }
  const childName = text(b.childName, 'The child name', 120);
  const childDob = dateOnly(b.childDob, 'The child date of birth');
  if (childDob > new Date()) throw new HttpError(400, 'The date of birth cannot be in the future');
  const when = dateOnly(b.dedicatedOn, 'The dedication date');
  const done = when <= today();
  const r = await prisma.$transaction(async (db) => {
    const no = await nextSeq(db, 'DEDICATION');
    return db.childDedication.create({
      data: {
        requestNo: `DD-${pad(no)}`, memberId, guardianName, guardianPhone, guardianEmail, childName, childDob, childGender: gender(b.childGender),
        fatherName: opt(b.fatherName, 120), motherName: opt(b.motherName, 120), notes: opt(b.notes, 500),
        status: done ? 'COMPLETED' : 'APPROVED', scheduledOn: when, place: opt(b.place, 160), officiant: opt(b.officiant, 160),
        decidedById: by, decidedAt: new Date(), completedAt: done ? new Date() : null, recordedById: by,
      },
    });
  });
  await audit(by, 'DEDICATION_RECORD', 'ChildDedication', r.id);
  later(r);
  res.status(201).json({ ...shape(r), notified: !!(memberId || guardianPhone || guardianEmail) });
});

dedicationRoutes.post('/:id/decide', clerk, async (req, res) => {
  const id = String(req.params.id), b = req.body ?? {}, by = res.locals.user.id;
  const decision = ['APPROVED', 'REJECTED'].find((s) => s === b.decision);
  if (!decision) throw new HttpError(400, 'Choose approve or reject');
  let data: Record<string, unknown>;
  if (decision === 'APPROVED') {
    const scheduledOn = dateOnly(b.scheduledOn, 'The dedication date');
    if (scheduledOn < today()) throw new HttpError(400, 'The dedication date cannot be in the past');
    data = { scheduledOn, place: opt(b.place, 160), officiant: opt(b.officiant, 160), decisionNote: opt(b.note, 500) };
  } else {
    data = { decisionNote: text(b.note, 'A reason', 500) };
  }
  const { count } = await prisma.childDedication.updateMany({ where: { id, status: 'REQUESTED' }, data: { ...data, status: decision, decidedById: by, decidedAt: new Date() } });
  if (!count) throw new HttpError(409, 'This request has already been decided');
  const r = await prisma.childDedication.findUniqueOrThrow({ where: { id } });
  await audit(by, `DEDICATION_${decision}`, 'ChildDedication', id);
  later(r);
  res.json({ ok: true });
});

dedicationRoutes.post('/:id/complete', clerk, async (req, res) => {
  const id = String(req.params.id);
  const { count } = await prisma.childDedication.updateMany({ where: { id, status: 'APPROVED' }, data: { status: 'COMPLETED', completedAt: new Date() } });
  if (!count) throw new HttpError(409, 'Only an approved dedication can be marked as completed');
  const r = await prisma.childDedication.findUniqueOrThrow({ where: { id } });
  await audit(res.locals.user.id, 'DEDICATION_COMPLETE', 'ChildDedication', id);
  later(r);
  res.json({ ok: true });
});

dedicationRoutes.post('/:id/cancel', clerk, async (req, res) => {
  const id = String(req.params.id), reason = text(req.body?.reason, 'A reason', 300);
  const { count } = await prisma.childDedication.updateMany({ where: { id, status: { in: ['REQUESTED', 'APPROVED'] } }, data: { status: 'CANCELLED', decisionNote: reason } });
  if (!count) throw new HttpError(409, 'That request can no longer be cancelled');
  const r = await prisma.childDedication.findUniqueOrThrow({ where: { id } });
  await audit(res.locals.user.id, 'DEDICATION_CANCEL', 'ChildDedication', id, { reason });
  later(r);
  res.json({ ok: true });
});