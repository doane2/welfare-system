import { Router } from 'express';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { HttpError } from '../../middleware/errorHandler';
import { dateOnly, iso, nextSeq, nice, opt, pad, signedIn, staff, text } from '../../lib/guards';
import { makeToken, verifyUrl } from '../../lib/verify';

export const milestoneRoutes = Router();
milestoneRoutes.use(...signedIn);
// Restricted register: only the Clerk, Church Administrator and Pastor can open it, and every read is audited.
const readers = staff('CHURCH_CLERK', 'CHURCH_ADMIN', 'PASTOR');
const clerk = staff('CHURCH_CLERK');
const TYPES = ['BAPTISM', 'PROFESSION_OF_FAITH', 'REBAPTISM', 'CHILD_DEDICATION', 'MEMBERSHIP_RESTORED'];

const namesOf = async (ids: string[]) =>
  new Map((await prisma.member.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true, membershipNo: true } })).map((m) => [m.id, m]));

milestoneRoutes.get('/', readers, async (_req, res) => {
  const rows = await prisma.memberMilestone.findMany({ orderBy: { occurredOn: 'desc' }, take: 500 });
  await audit(res.locals.user.id, 'MILESTONES_READ', 'MemberMilestone');
  const who = await namesOf(rows.map((r) => r.memberId));
  const live = rows.filter((r) => !r.voidedAt);
  const year = new Date().getFullYear();
  const byYear = Array.from({ length: 6 }, (_, i) => ({ label: String(year - 5 + i), value: live.filter((r) => r.occurredOn.getUTCFullYear() === year - 5 + i).length }));
  const byType = Object.entries(live.reduce<Record<string, number>>((t, r) => ({ ...t, [nice(r.type)]: (t[nice(r.type)] ?? 0) + 1 }), {})).map(([label, value]) => ({ label, value }));
  res.json({
    kpis: { total: live.length, thisYear: live.filter((r) => r.occurredOn.getUTCFullYear() === year).length, voided: rows.length - live.length },
    byYear, byType,
    items: rows.map((r) => ({ ...r, occurredOn: iso(r.occurredOn), member: who.get(r.memberId) ?? null })),
  });
});

milestoneRoutes.get('/member/:memberId', readers, async (req, res) => {
  const id = String(req.params.memberId);
  await audit(res.locals.user.id, 'MILESTONES_READ_MEMBER', 'Member', id);
  const rows = await prisma.memberMilestone.findMany({ where: { memberId: id }, orderBy: { occurredOn: 'desc' } });
  res.json(rows.map((r) => ({ ...r, occurredOn: iso(r.occurredOn) })));
});

milestoneRoutes.post('/', clerk, async (req, res) => {
  const b = req.body ?? {}, by = res.locals.user.id;
  const type = TYPES.find((t) => t === b.type);
  if (!type) throw new HttpError(400, 'Choose the kind of record');
  const occurredOn = dateOnly(b.occurredOn, 'The date');
  if (occurredOn > new Date()) throw new HttpError(400, 'The date cannot be in the future');
  const m = await prisma.member.findUnique({ where: { id: String(b.memberId ?? '') } });
  if (!m) throw new HttpError(400, 'Choose a member');
  const row = await prisma.$transaction(async (db) => {
    const no = await nextSeq(db, 'CERT');
    const r = await db.memberMilestone.create({
      data: { memberId: m.id, type, occurredOn, place: opt(b.place, 160), officiant: opt(b.officiant, 160), notes: opt(b.notes, 500), certificateNo: `CSDA-CT-${pad(no)}`, recordedById: by },
    });
    if ((type === 'BAPTISM' || type === 'PROFESSION_OF_FAITH') && !m.baptismDate) await db.member.update({ where: { id: m.id }, data: { baptismDate: occurredOn } });
    await audit(by, 'MILESTONE_CREATE', 'MemberMilestone', r.id, { type }, db);
    return r;
  });
  res.status(201).json(row);
});

milestoneRoutes.post('/:id/void', clerk, async (req, res) => {
  const id = String(req.params.id), reason = text(req.body?.reason, 'A reason', 300);
  const { count } = await prisma.memberMilestone.updateMany({ where: { id, voidedAt: null }, data: { voidedAt: new Date(), voidReason: reason, voidedById: res.locals.user.id } });
  if (!count) throw new HttpError(409, 'That record is already voided');
  await audit(res.locals.user.id, 'MILESTONE_VOID', 'MemberMilestone', id, { reason });
  res.json({ ok: true });
});

milestoneRoutes.get('/:id/certificate', readers, async (req, res) => {
  const r = await prisma.memberMilestone.findUnique({ where: { id: String(req.params.id) } });
  if (!r || r.voidedAt) throw new HttpError(404, 'Certificate not found');
  const m = await prisma.member.findUniqueOrThrow({ where: { id: r.memberId } });
  await audit(res.locals.user.id, 'MILESTONE_CERTIFICATE_READ', 'MemberMilestone', r.id);
  const qr = await QRCode.toBuffer(verifyUrl(makeToken('C', r.certificateNo)), { margin: 1, width: 220 });
  const doc = new PDFDocument({ size: 'A4', margin: 50 });
  res.type('application/pdf').attachment(`${r.certificateNo}.pdf`);
  Object.assign(res.locals, { watermark: true, qr, qrCaption: 'Scan to verify' });
  doc.pipe(res);
  const W = doc.page.width, H = doc.page.height;
  doc.rect(20, 20, W - 40, H - 40).lineWidth(3).stroke('#c99a2e');
  doc.fillColor('#102a43').fontSize(26).text('Crater SDA Church', 0, 70, { align: 'center' });
  doc.fontSize(15).fillColor('#486581').text('Certificate of ' + nice(r.type), 0, 112, { align: 'center' });
  doc.fontSize(12).fillColor('#627d98').text('This certifies that', 0, 170, { align: 'center' });
  doc.fontSize(28).fillColor('#102a43').text(m.fullName, 0, 195, { align: 'center' });
  doc.fontSize(13).fillColor('#486581').text(`${nice(r.type)} on ${r.occurredOn.toLocaleDateString('en-GB', { timeZone: 'UTC', dateStyle: 'long' })}${r.place ? ` at ${r.place}` : ''}`, 0, 250, { align: 'center' });
  if (r.officiant) doc.fontSize(11).text(`Officiated by ${r.officiant}`, 0, 280, { align: 'center' });
  doc.fontSize(10).fillColor('#627d98').text(`Certificate ${r.certificateNo}`, 60, H - 110);

  doc.end();
});
