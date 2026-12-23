import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { HttpError } from '../../middleware/errorHandler';
import { nextSeq, nice, opt, pad, signedIn, staff } from '../../lib/guards';
import { NOTICE_VERSION, PURPOSES, consentState } from '../../lib/consent';
import { messageMember } from '../../services/messenger';

export const privacyRoutes = Router();
privacyRoutes.use(...signedIn);
const TYPES = ['ACCESS', 'CORRECTION', 'ERASURE', 'RESTRICTION', 'WITHDRAW_CONSENT'];
const DUE_DAYS = 14; // The church sets its own target. Confirm it with the church's data protection lead.
const officers = staff('CHURCH_CLERK', 'CHURCH_ADMIN');
const memberOf = (res: any) => {
  const id = res.locals.user.memberId;
  if (!id) throw new HttpError(400, 'No member record is linked to this account');
  return id as string;
};

async function bundle(memberId: string) {
  const [m, cells, gifts, pledges, consents, requests, milestones, duties] = await Promise.all([
    prisma.member.findUniqueOrThrow({ where: { id: memberId } }),
    prisma.cellMembership.findMany({ where: { memberId }, include: { cell: { select: { name: true } } } }),
    prisma.cellContribution.findMany({ where: { memberId }, select: { receiptNo: true, amount: true, paidAt: true, status: true, method: true }, orderBy: { paidAt: 'desc' } }),
    prisma.pledge.findMany({ where: { memberId }, select: { amount: true, createdAt: true, cancelledAt: true } }),
    prisma.consentRecord.findMany({ where: { memberId }, orderBy: { createdAt: 'asc' }, select: { purpose: true, granted: true, noticeVersion: true, source: true, createdAt: true } }),
    prisma.dataRequest.findMany({ where: { memberId }, orderBy: { createdAt: 'desc' }, select: { requestNo: true, type: true, status: true, response: true, createdAt: true } }),
    prisma.memberMilestone.findMany({ where: { memberId, voidedAt: null }, select: { type: true, occurredOn: true, place: true, certificateNo: true } }),
    prisma.dutyAssignment.findMany({ where: { memberId, status: { not: 'REMOVED' } }, include: { service: true, dutyType: true } }),
  ]);
  return {
    exportedAt: new Date().toISOString(), noticeVersion: NOTICE_VERSION,
    member: {
      membershipNo: m.membershipNo, fullName: m.fullName, phone: m.phone, email: m.email, gender: m.gender, dateOfBirth: m.dateOfBirth, joinedOn: m.joinedOn,
      baptismDate: m.baptismDate, status: m.status, nextOfKinName: m.nextOfKinName, nextOfKinPhone: m.nextOfKinPhone, language: m.language, smsOnly: m.smsOnly, registeredAt: m.createdAt,
    },
    prayerCells: cells.map((c) => ({ cell: c.cell.name, joinedAt: c.joinedAt, leftAt: c.leftAt })),
    contributions: gifts, pledges, consents, requests, milestones,
    duties: duties.map((d) => ({ duty: d.dutyType.name, date: d.service.serviceDate, status: d.status })),
  };
}

privacyRoutes.get('/me', async (_req, res) => {
  const id = res.locals.user.memberId;
  if (!id) return void res.json({ member: null });
  const m = await prisma.member.findUniqueOrThrow({ where: { id } });
  res.json({
    member: { fullName: m.fullName, membershipNo: m.membershipNo, language: m.language, smsOnly: m.smsOnly },
    consents: await consentState(id), noticeVersion: NOTICE_VERSION, dueDays: DUE_DAYS,
    history: await prisma.consentRecord.findMany({ where: { memberId: id }, orderBy: { createdAt: 'desc' }, take: 12, select: { purpose: true, granted: true, source: true, createdAt: true } }),
    requests: await prisma.dataRequest.findMany({ where: { memberId: id }, orderBy: { createdAt: 'desc' }, take: 20 }),
  });
});

privacyRoutes.post('/consent', async (req, res) => {
  const memberId = memberOf(res);
  const purpose = PURPOSES.find((p) => p === req.body?.purpose);
  if (!purpose) throw new HttpError(400, 'Unknown purpose');
  const granted = !!req.body?.granted;
  if (purpose === 'RECORDS' && !granted) throw new HttpError(400, 'To withdraw consent for your membership record, send a request below so the Clerk can discuss what happens to your record');
  await prisma.consentRecord.create({ data: { memberId, purpose, granted, noticeVersion: NOTICE_VERSION, source: 'PORTAL', recordedById: res.locals.user.id } });
  await audit(res.locals.user.id, granted ? 'CONSENT_GRANT' : 'CONSENT_WITHDRAW', 'Member', memberId, { purpose });
  res.json({ ok: true });
});

privacyRoutes.post('/preferences', async (req, res) => {
  const memberId = memberOf(res);
  const language = req.body?.language === 'sw' ? 'sw' : 'en';
  await prisma.member.update({ where: { id: memberId }, data: { language, smsOnly: !!req.body?.smsOnly } });
  await audit(res.locals.user.id, 'PREFERENCES_UPDATE', 'Member', memberId);
  res.json({ ok: true });
});

privacyRoutes.post('/requests', async (req, res) => {
  const memberId = memberOf(res);
  const type = TYPES.find((t) => t === req.body?.type);
  const details = opt(req.body?.details, 1000);
  if (!type) throw new HttpError(400, 'Choose the kind of request');
  if (type !== 'ACCESS' && !details) throw new HttpError(400, 'Tell us what you would like changed or removed');
  if (await prisma.dataRequest.count({ where: { memberId, status: { in: ['OPEN', 'IN_PROGRESS'] } } }) >= 3) throw new HttpError(409, 'You already have open requests. Wait for a reply first');
  const r = await prisma.$transaction(async (db) => {
    const no = await nextSeq(db, 'DSR');
    return db.dataRequest.create({ data: { requestNo: `DSR-${pad(no)}`, memberId, type, details, dueAt: new Date(Date.now() + DUE_DAYS * 864e5) } });
  });
  await audit(res.locals.user.id, 'DATA_REQUEST', 'DataRequest', r.id, { type });
  res.status(201).json(r);
});

privacyRoutes.get('/export', async (_req, res) => {
  const memberId = memberOf(res);
  await audit(res.locals.user.id, 'DATA_EXPORT_SELF', 'Member', memberId);
  res.attachment('my-church-data.json').type('json').send(JSON.stringify(await bundle(memberId), null, 2));
});

// ----- Clerk and Church Administrator -----
privacyRoutes.get('/admin/overview', officers, async (_req, res) => {
  const now = new Date();
  const [reqs, members, notices] = await Promise.all([
    prisma.dataRequest.findMany({ orderBy: { createdAt: 'desc' }, take: 300 }),
    prisma.member.findMany({ where: { status: { in: ['ACTIVE', 'PENDING'] } }, select: { id: true, consentAt: true } }),
    prisma.consentRecord.findMany({ where: { purpose: 'NOTICES' }, orderBy: { createdAt: 'desc' } }),
  ]);
  const who = new Map((await prisma.member.findMany({ where: { id: { in: reqs.map((r) => r.memberId) } }, select: { id: true, fullName: true, membershipNo: true } })).map((m) => [m.id, m]));
  const latest = new Map<string, boolean>();
  for (const n of notices) if (!latest.has(n.memberId)) latest.set(n.memberId, n.granted);
  const open = reqs.filter((r) => ['OPEN', 'IN_PROGRESS'].includes(r.status));
  const count = (xs: string[]) => Object.entries(xs.reduce<Record<string, number>>((t, x) => ({ ...t, [x]: (t[x] ?? 0) + 1 }), {})).map(([label, value]) => ({ label, value }));
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
    return { label: d.toLocaleString('en-GB', { month: 'short' }), value: reqs.filter((r) => r.createdAt.getMonth() === d.getMonth() && r.createdAt.getFullYear() === d.getFullYear()).length };
  });
  res.json({
    dueDays: DUE_DAYS,
    kpis: {
      open: open.length, overdue: open.filter((r) => r.dueAt < now).length,
      completedThisYear: reqs.filter((r) => r.status === 'COMPLETED' && r.completedAt && r.completedAt.getFullYear() === now.getFullYear()).length,
      consentCoverage: members.length ? Math.round((100 * members.filter((m) => m.consentAt).length) / members.length) : 0,
      optedOut: [...latest.values()].filter((g) => !g).length,
    },
    byStatus: count(reqs.map((r) => r.status)), byType: count(reqs.map((r) => r.type)), months,
    requests: reqs.map((r) => ({ ...r, member: who.get(r.memberId) ?? null, overdue: ['OPEN', 'IN_PROGRESS'].includes(r.status) && r.dueAt < now })),
  });
});

privacyRoutes.post('/admin/requests/:id', officers, async (req, res) => {
  const id = String(req.params.id);
  const status = ['IN_PROGRESS', 'COMPLETED', 'REJECTED'].find((s) => s === req.body?.status);
  const response = opt(req.body?.response, 2000);
  if (!status) throw new HttpError(400, 'Choose a status');
  if (status !== 'IN_PROGRESS' && !response) throw new HttpError(400, 'A reply to the member is required');
  const { count } = await prisma.dataRequest.updateMany({
    where: { id, status: { in: ['OPEN', 'IN_PROGRESS'] } },
    data: { status, response: response ?? undefined, handledById: res.locals.user.id, completedAt: status === 'IN_PROGRESS' ? null : new Date() },
  });
  if (!count) throw new HttpError(409, 'That request is already closed');
  const r = await prisma.dataRequest.findUniqueOrThrow({ where: { id } });
  await audit(res.locals.user.id, `DATA_REQUEST_${status}`, 'DataRequest', id);
  messageMember(r.memberId, 'request_update', { type: nice(r.type), status: nice(status) }, { essential: true, related: ['DataRequest', r.id] }).catch((e) => console.error(e.message));
  res.json({ ok: true });
});

privacyRoutes.get('/admin/members/:memberId/export', officers, async (req, res) => {
  const id = String(req.params.memberId);
  await audit(res.locals.user.id, 'DATA_EXPORT_STAFF', 'Member', id);
  res.attachment('member-data.json').type('json').send(JSON.stringify(await bundle(id), null, 2));
});

privacyRoutes.post('/admin/consent', staff('CHURCH_CLERK'), async (req, res) => {
  const purpose = PURPOSES.find((p) => p === req.body?.purpose);
  const memberId = String(req.body?.memberId ?? '');
  if (!purpose || !memberId) throw new HttpError(400, 'Choose a member and a purpose');
  await prisma.member.findUniqueOrThrow({ where: { id: memberId } });
  await prisma.consentRecord.create({ data: { memberId, purpose, granted: !!req.body?.granted, noticeVersion: NOTICE_VERSION, source: 'CLERK', note: opt(req.body?.note, 300), recordedById: res.locals.user.id } });
  await audit(res.locals.user.id, 'CONSENT_RECORDED_BY_CLERK', 'Member', memberId, { purpose });
  res.json({ ok: true });
});
