import { Router } from 'express';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { HttpError } from '../../middleware/errorHandler';
import { has, nextSeq, need, opt, pad, phone254, signedIn, staff, text } from '../../lib/guards';
import { NOTICE_VERSION } from '../../lib/consent';
import { makeToken, verifyUrl } from '../../lib/verify';
import { messageMember } from '../../services/messenger';
import { assertUnique } from '../../lib/unique';

export const transferRoutes = Router();
transferRoutes.use(...signedIn);
const VIEWERS = ['CHURCH_CLERK', 'CHURCH_ADMIN', 'BOARD_MEMBER', 'PASTOR'];
const clerk = staff('CHURCH_CLERK');
const votes = (v: unknown) => {
  if (v === undefined || v === '' || v === null) return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 1000) throw new HttpError(400, 'Votes must be whole numbers');
  return n;
};
async function openFor(memberId: string) {
  if (await prisma.membershipTransfer.findFirst({ where: { memberId, status: { in: ['REQUESTED', 'APPROVED'] } } })) throw new HttpError(409, 'This member already has an open transfer');
}

transferRoutes.get('/', async (_req, res) => {
  const u = res.locals.user;
  need(u, ...VIEWERS);
  const rows = await prisma.membershipTransfer.findMany({ orderBy: { createdAt: 'desc' }, take: 300 });
  const meetings = await prisma.meeting.findMany({ where: { committee: { type: 'CHURCH_BOARD' } }, orderBy: { startsAt: 'desc' }, take: 12, select: { id: true, title: true, startsAt: true } });
  const nos = new Map((await prisma.member.findMany({ where: { id: { in: rows.flatMap((r) => (r.memberId ? [r.memberId] : [])) } }, select: { id: true, membershipNo: true } })).map((m) => [m.id, m.membershipNo]));
  const now = new Date();
  const series = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1);
    const inMonth = rows.filter((r) => r.createdAt.getMonth() === d.getMonth() && r.createdAt.getFullYear() === d.getFullYear());
    return { label: d.toLocaleString('en-GB', { month: 'short' }), in: inMonth.filter((r) => r.direction === 'IN').length, out: inMonth.filter((r) => r.direction === 'OUT').length };
  });
  res.json({ canManage: has(u, 'CHURCH_CLERK'), meetings, series, items: rows.map((r) => ({ ...r, membershipNo: r.memberId ? nos.get(r.memberId) ?? null : null })) });
});

transferRoutes.get('/mine', async (_req, res) => {
  const id = res.locals.user.memberId;
  if (!id) return void res.json({ canSelf: false, items: [] });
  res.json({ canSelf: true, items: await prisma.membershipTransfer.findMany({ where: { memberId: id }, orderBy: { createdAt: 'desc' } }) });
});

async function create(by: string, b: any, self: boolean) {
  const direction = self ? 'OUT' : b.direction === 'IN' ? 'IN' : b.direction === 'OUT' ? 'OUT' : null;
  if (!direction) throw new HttpError(400, 'Choose transfer in or transfer out');
  const otherChurch = text(b.otherChurch, 'The other church', 160);
  let personName: string, phone: string | null = null, memberId: string | null = null;
  if (direction === 'OUT') {
    const m = await prisma.member.findUnique({ where: { id: String(b.memberId ?? '') } });
    if (!m || m.status !== 'ACTIVE') throw new HttpError(400, 'Only an active member can transfer out');
    await openFor(m.id);
    personName = m.fullName; phone = m.phone; memberId = m.id;
  } else {
    personName = text(b.personName, 'Name', 120);
    phone = phone254(b.phone);
    if (!b.consent) throw new HttpError(400, 'Confirm that the person has agreed to the transfer and to being recorded');
    await assertUnique({ fullName: personName, phone });
  }
  return prisma.$transaction(async (db) => {
    const no = await nextSeq(db, 'TRANSFER');
    const t = await db.membershipTransfer.create({
      data: { requestNo: `TR-${pad(no)}`, direction, memberId, personName, phone, otherChurch, otherChurchContact: opt(b.otherChurchContact, 200), reason: opt(b.reason, 500), requestedById: by, bySelf: self },
    });
    await audit(by, 'TRANSFER_REQUEST', 'MembershipTransfer', t.id, { direction }, db);
    return t;
  });
}
transferRoutes.post('/', clerk, async (req, res) => { res.status(201).json(await create(res.locals.user.id, req.body ?? {}, false)); });
transferRoutes.post('/self', async (req, res) => {
  const memberId = res.locals.user.memberId;
  if (!memberId) throw new HttpError(400, 'No member record is linked to this account');
  res.status(201).json(await create(res.locals.user.id, { ...req.body, memberId }, true));
});

transferRoutes.post('/:id/decide', clerk, async (req, res) => {
  const id = String(req.params.id), b = req.body ?? {};
  const decision = ['APPROVED', 'REJECTED'].find((s) => s === b.decision);
  if (!decision) throw new HttpError(400, 'Choose approve or reject');
  const note = text(b.note, 'The Board’s decision note', 1000);
  let meetingId: string | null = null;
  if (b.meetingId) {
    const m = await prisma.meeting.findFirst({ where: { id: String(b.meetingId), committee: { type: 'CHURCH_BOARD' } }, include: { committee: true, attendance: true } });
    if (!m) throw new HttpError(400, 'Choose a Church Board meeting');
    const present = m.attendance.filter((a) => a.status === 'PRESENT').length;
    if (m.committee.quorum && present < m.committee.quorum) throw new HttpError(409, `No quorum: ${present} present, ${m.committee.quorum} needed`);
    meetingId = m.id;
  }
  const { count } = await prisma.membershipTransfer.updateMany({
    where: { id, status: 'REQUESTED' },
    data: { status: decision, decisionNote: note, decidedById: res.locals.user.id, decidedAt: new Date(), boardMeetingId: meetingId, votesFor: votes(b.votesFor), votesAgainst: votes(b.votesAgainst), votesAbstain: votes(b.votesAbstain) },
  });
  if (!count) throw new HttpError(409, 'This request has already been decided');
  const t = await prisma.membershipTransfer.findUniqueOrThrow({ where: { id } });
  await audit(res.locals.user.id, `TRANSFER_${decision}`, 'MembershipTransfer', id);
  if (t.memberId) messageMember(t.memberId, 'transfer_update', { ref: t.requestNo, status: decision }, { essential: true, related: ['MembershipTransfer', id] }).catch((e) => console.error(e.message));
  res.json({ ok: true });
});

transferRoutes.post('/:id/complete', clerk, async (req, res) => {
  const id = String(req.params.id), by = res.locals.user.id;
  const t = await prisma.membershipTransfer.findUnique({ where: { id } });
  if (!t || t.status !== 'APPROVED') throw new HttpError(409, 'Only an approved request can be completed');
  await prisma.$transaction(async (db) => {
    const no = await nextSeq(db, 'LETTER'), now = new Date();
    const { count } = await db.membershipTransfer.updateMany({ where: { id, status: 'APPROVED' }, data: { status: 'COMPLETED', completedAt: now, letterIssuedAt: now, letterNo: `CSDA-TL-${pad(no)}` } });
    if (!count) throw new HttpError(409, 'Already completed');
    if (t.direction === 'OUT') {
      const m = await db.member.findUniqueOrThrow({ where: { id: t.memberId! } });
      if (m.status !== 'TRANSFERRED') {
        await db.member.update({ where: { id: m.id }, data: { status: 'TRANSFERRED' } });
        await db.memberHistory.create({ data: { memberId: m.id, fromStatus: m.status, toStatus: 'TRANSFERRED', reason: `Transfer to ${t.otherChurch} (${t.requestNo})`, changedById: by } });
        await db.cellMembership.updateMany({ where: { memberId: m.id, leftAt: null }, data: { leftAt: now, transferReason: `Transferred out (${t.requestNo})` } });
        await db.roleAssignment.updateMany({ where: { revokedAt: null, role: { in: ['CELL_LEADER', 'CELL_SECRETARY'] }, user: { memberId: m.id } }, data: { revokedAt: now, revokeReason: 'Member transferred out' } });
        await db.household.updateMany({ where: { headId: m.id }, data: { headId: null } });
        await db.user.updateMany({ where: { memberId: m.id, isPrimary: false, roles: { none: { revokedAt: null, role: { not: 'MEMBER' } } } }, data: { status: 'DEACTIVATED', tokenVersion: { increment: 1 } } });
      }
    } else {
      await assertUnique({ fullName: t.personName, phone: t.phone }, undefined, db);
      const seq = await nextSeq(db, 'MEMBER');
      const created = await db.member.create({
        data: {
          membershipNo: `CSDA-${pad(seq)}`, fullName: t.personName, phone: t.phone, status: 'ACTIVE', joinedOn: now, consentAt: now, verifiedById: by, verifiedAt: now,
          history: { create: { toStatus: 'ACTIVE', reason: `Transfer in from ${t.otherChurch} (${t.requestNo})`, changedById: by } },
        },
      });
      await db.consentRecord.create({ data: { memberId: created.id, purpose: 'RECORDS', granted: true, noticeVersion: NOTICE_VERSION, source: 'TRANSFER_IN', recordedById: by } });
      await db.membershipTransfer.update({ where: { id }, data: { memberId: created.id } });
    }
    await audit(by, 'TRANSFER_COMPLETE', 'MembershipTransfer', id, { direction: t.direction }, db);
  });
  if (t.memberId) messageMember(t.memberId, 'transfer_update', { ref: t.requestNo, status: 'completed' }, { essential: true }).catch((e) => console.error(e.message));
  res.json({ ok: true });
});

transferRoutes.post('/:id/cancel', clerk, async (req, res) => {
  const id = String(req.params.id), reason = text(req.body?.reason, 'A reason', 300);
  const { count } = await prisma.membershipTransfer.updateMany({ where: { id, status: { in: ['REQUESTED', 'APPROVED'] } }, data: { status: 'CANCELLED', cancelReason: reason } });
  if (!count) throw new HttpError(409, 'That request can no longer be cancelled');
  await audit(res.locals.user.id, 'TRANSFER_CANCEL', 'MembershipTransfer', id, { reason });
  res.json({ ok: true });
});

transferRoutes.get('/:id/letter', async (req, res) => {
  const u = res.locals.user;
  const t = await prisma.membershipTransfer.findUnique({ where: { id: String(req.params.id) } });
  const allowed = !!t && (has(u, 'CHURCH_CLERK', 'CHURCH_ADMIN') || (!!u.memberId && t.memberId === u.memberId));
  if (!t || !allowed || t.status !== 'COMPLETED' || !t.letterNo) throw new HttpError(404, 'Letter not found');
  await audit(u.id, 'TRANSFER_LETTER_READ', 'MembershipTransfer', t.id);
  const qr = await QRCode.toBuffer(verifyUrl(makeToken('L', t.letterNo)), { margin: 1, width: 220 });
  const day = (d?: Date | null) => (d ? d.toLocaleDateString('en-GB', { timeZone: 'Africa/Nairobi', dateStyle: 'long' }) : '-');
  const doc = new PDFDocument({ size: 'A4', margins: { top: 60, left: 60, right: 60, bottom: 130 } });
  res.type('application/pdf').attachment(`${t.letterNo}.pdf`);
  Object.assign(res.locals, { watermark: true, qr, qrCaption: 'Scan to verify this letter' });
  doc.pipe(res);
  doc.fontSize(14).fillColor('#102a43').text(t.direction === 'OUT' ? 'LETTER OF TRANSFER' : 'ACKNOWLEDGEMENT OF TRANSFER IN').moveDown(0.5);
  doc.fontSize(10).fillColor('#627d98').text(`Reference: ${t.letterNo}    Issued: ${day(t.letterIssuedAt)}`).moveDown(1.2);
  doc.fontSize(11).fillColor('#102a43').text(`To: The Church Clerk, ${t.otherChurch}`).moveDown(0.8);
  doc.font('Helvetica-Bold').text(`Re: ${t.personName}`).font('Helvetica').moveDown(0.8);
  if (t.direction === 'OUT') {
    doc.text(`This letter confirms that ${t.personName} is a member of Crater SDA Church, Nakuru, and that the Church Board approved the transfer of membership to your church on ${day(t.decidedAt)}.`, { align: 'left' }).moveDown(0.6);
    doc.text('We ask that you receive them into fellowship, and we release their membership record from this church with effect from the date of this letter. Please confirm receipt to the Church Clerk.');
  } else {
    doc.text(`Crater SDA Church has received ${t.personName} into membership on ${day(t.completedAt)}, following the request from ${t.otherChurch}.`).moveDown(0.6);
    doc.text('Thank you for your care of this member. Please update your records accordingly.');
  }
  doc.moveDown(3).text('______________________________').text('Church Clerk, Crater SDA Church');

  doc.end();
});
