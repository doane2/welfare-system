import { Router } from 'express';
import { randomBytes } from 'crypto';
import bcrypt from 'bcrypt';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { authenticate, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';

export const reportRoutes = Router();
const anyone = [authenticate, requireRole('MEMBER', 'CELL_LEADER', 'CELL_SECRETARY')];
const officer = [authenticate, requireRole('CELL_LEADER', 'CELL_SECRETARY')];
const holds = (user: any, cellId: string) => user.roles.some((r: any) => r.cellId === cellId && r.role.startsWith('CELL_'));

async function myCellIds(user: any) {
  const rows = user.memberId
    ? await prisma.cellMembership.findMany({ where: { memberId: user.memberId, leftAt: null } }) : [];
  return [...rows.map((r) => r.cellId), ...user.roles.filter((r: any) => r.cellId).map((r: any) => r.cellId as string)];
}

async function snapshot(cellId: string, from: string, to: string) {
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (!day.test(from) || !day.test(to) || from > to) throw new HttpError(400, 'Choose a valid period');
  const cell = await prisma.prayerCell.findUniqueOrThrow({ where: { id: cellId } });
  const rows = await prisma.cellContribution.findMany({
    where: { cellId, status: 'POSTED', paidAt: { gte: new Date(`${from}T00:00:00+03:00`), lte: new Date(`${to}T23:59:59.999+03:00`) } },
    include: { harambee: true }, orderBy: { paidAt: 'asc' },
  });
  return {
    cell: cell.name, from, to,
    total: rows.reduce((t, r) => t + Math.round(Number(r.amount) * 100), 0) / 100,
    entries: rows.map((r) => ({ date: r.paidAt.toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' }), receipt: r.receiptNo, amount: Number(r.amount), purpose: r.harambee?.title ?? 'General' })),
  };
}

reportRoutes.get('/', ...anyone, async (_req, res) => {
  res.json(await prisma.cellReport.findMany({
    where: { status: 'PUBLISHED', cellId: { in: await myCellIds(res.locals.user) } },
    select: { id: true, reportNo: true, cellId: true, periodStart: true, periodEnd: true, cell: { select: { name: true } } },
    orderBy: { publishedAt: 'desc' },
  }));
});

reportRoutes.post('/:cellId/:action', ...officer, async (req, res) => {
  const { cellId, action } = req.params as Record<string, string>;
  const user = res.locals.user;
  if (!holds(user, cellId)) throw new HttpError(403, 'Not your cell');
  const { from, to } = req.body ?? {};
  const data = await snapshot(cellId, String(from), String(to));
  if (action === 'preview') return void res.json(data);
  if (action !== 'publish') throw new HttpError(404, 'Unknown action');
  const report = await prisma.$transaction(async (db) => {
    const seq = await db.sequence.upsert({
      where: { key: 'REPORT' }, create: { key: 'REPORT', value: 1 }, update: { value: { increment: 1 } },
    });
    const created = await db.cellReport.create({
      data: {
        reportNo: `CSDA-RPT-${String(seq.value).padStart(5, '0')}`, cellId, type: 'CUSTOM',
        periodStart: new Date(data.from), periodEnd: new Date(data.to), snapshot: { ...data, by: user.fullName },
        status: 'PUBLISHED', verifyCode: randomBytes(12).toString('hex'),
        generatedById: user.id, publishedById: user.id, publishedAt: new Date(),
      },
    });
    await audit(user.id, 'REPORT_PUBLISH', 'CellReport', created.id, undefined, db);
    return created;
  });
  res.status(201).json({ id: report.id, reportNo: report.reportNo });
});

reportRoutes.post('/withdraw/report/:id', ...officer, async (req, res) => {
  const report = await prisma.cellReport.findUniqueOrThrow({ where: { id: String(req.params.id) } });
  const reason = String(req.body?.reason ?? '').trim();
  if (!holds(res.locals.user, report.cellId)) throw new HttpError(403, 'Not your cell');
  if (!reason || report.status !== 'PUBLISHED') throw new HttpError(400, 'A reason is required');
  await prisma.cellReport.update({
    where: { id: report.id },
    data: { status: 'WITHDRAWN', withdrawnById: res.locals.user.id, withdrawnAt: new Date(), withdrawReason: reason },
  });
  await audit(res.locals.user.id, 'REPORT_WITHDRAW', 'CellReport', report.id, { reason });
  res.json({ ok: true });
});

reportRoutes.get('/:id/pdf', ...anyone, async (req, res) => {
  const report = await prisma.cellReport.findUnique({ where: { id: String(req.params.id) } });
  if (!report || report.status !== 'PUBLISHED' || !(await myCellIds(res.locals.user)).includes(report.cellId))
    throw new HttpError(404, 'Report not found');
  const s = report.snapshot as any;
  const base = process.env.ECO_PUBLIC_API_URL ?? 'http://localhost:4100';
  const qr = await QRCode.toBuffer(`${base}/verify/${report.verifyCode}`);
  const doc = new PDFDocument({ margin: 50, bufferPages: true });
  res.type('application/pdf').attachment(`${report.reportNo}.pdf`);
  doc.pipe(res);
  doc.fontSize(16).text('Crater SDA Church').fontSize(13).text(`${s.cell} Prayer Cell`);
  doc.fontSize(10).text(`${report.reportNo}  |  ${s.from} to ${s.to}  |  Published by ${s.by}`).moveDown();
  doc.fontSize(12).text(`Total received: KES ${s.total.toLocaleString()}`).moveDown().fontSize(10);
  for (const e of s.entries) doc.text(`${e.receipt}    ${e.purpose}    KES ${e.amount.toLocaleString()}`);
  doc.moveDown().image(qr, { width: 90 });
  const pages = doc.bufferedPageRange();
  for (let i = 0; i < pages.count; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0;
    doc.fontSize(8).text('Powered and Maintained by Doane BrightPath Digital', 50, doc.page.height - 30, { lineBreak: false });
  }
  doc.end();
});

export const verifyRoutes = Router();
verifyRoutes.get('/:code', async (req, res) => {
  const r = await prisma.cellReport.findUnique({ where: { verifyCode: String(req.params.code) } });
  res.type('text').send(r
    ? `${r.reportNo}: ${r.status}. Total KES ${(r.snapshot as any).total}. Powered and Maintained by Doane BrightPath Digital`
    : 'No such report');
});

export const accountRoutes = Router();
accountRoutes.post('/:memberId', authenticate, requireRole('CHURCH_CLERK'), async (req, res) => {
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  if (!email.includes('@')) throw new HttpError(400, 'Email required');
  const member = await prisma.member.findUniqueOrThrow({ where: { id: String(req.params.memberId) }, include: { user: true } });
  if (member.user) throw new HttpError(409, 'This member already has an account');
  const existing = await prisma.user.findUnique({ where: { email } });
  const last9 = (p: string | null) => (p ?? '').replace(/\D/g, '').slice(-9);
  if (existing && (existing.memberId || last9(existing.phone) !== last9(member.phone)))
    throw new HttpError(409, 'That email belongs to another person');
  const temporary = randomBytes(12).toString('base64url');
  const role = { create: { role: 'MEMBER' as const, assignedById: res.locals.user.id } };
  if (existing) await prisma.user.update({ where: { id: existing.id }, data: { memberId: member.id, roles: role } });
  else await prisma.user.create({
    data: {
      fullName: member.fullName, email, phone: member.phone!, memberId: member.id, status: 'ACTIVE',
      passwordHash: await bcrypt.hash(temporary, 12), roles: role,
    },
  });
  await audit(res.locals.user.id, 'MEMBER_ACCOUNT', 'Member', member.id);
  res.json({ temporaryPassword: existing ? null : temporary });
});