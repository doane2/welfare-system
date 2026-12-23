import { Router } from 'express';
import PDFDocument from 'pdfkit';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { drawTable } from '../../lib/pdfTable';
import { authenticate, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';
import { sendReceipt } from '../../services/receiptNotice';

export const harambeeRoutes = Router();
harambeeRoutes.use(authenticate, requireRole('TREASURER', 'CHURCH_ADMIN'));

const cents = (rows: { amount: unknown }[]) => rows.reduce((t, r) => t + Math.round(Number(r.amount) * 100), 0);
const kes = (n: unknown) => `KES ${Number(n ?? 0).toLocaleString('en-KE')}`;
const stamp = (d: Date) => d.toLocaleString('en-GB', { timeZone: 'Africa/Nairobi', dateStyle: 'medium', timeStyle: 'short' });
const pct = (raised: number, target: number) => (target ? Math.round((raised / target) * 100) : 0);

harambeeRoutes.get('/overview', async (_req, res) => {
  const list = await prisma.harambee.findMany({
    where: { status: { in: ['OPEN', 'CLOSED'] } },
    include: {
      cell: { select: { id: true, name: true } },
      contributions: { where: { status: 'POSTED' }, select: { amount: true, memberId: true, contributorName: true } },
    },
    orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
  });
  const byCell = new Map<string, any>();
  let target = 0, raised = 0;
  for (const h of list) {
    const r = cents(h.contributions) / 100, t = Number(h.targetAmount);
    const people = new Set(h.contributions.map((c) => c.memberId ?? c.contributorName ?? 'unknown'));
    const entry = byCell.get(h.cellId) ?? { id: h.cell.id, name: h.cell.name, target: 0, raised: 0, harambees: [] };
    entry.target += t; entry.raised += r;
    entry.harambees.push({
      id: h.id, title: h.title, status: h.status, target: t, raised: r, balance: Math.max(0, Math.round((t - r) * 100) / 100),
      pct: pct(r, t), contributors: people.size, gifts: h.contributions.length,
    });
    byCell.set(h.cellId, entry);
    target += t; raised += r;
  }
  const feed = await prisma.cellContribution.findMany({
    where: { status: 'POSTED', harambeeId: { not: null } }, orderBy: { createdAt: 'desc' }, take: 20,
    include: {
      cell: { select: { name: true } }, harambee: { select: { title: true } },
      member: { select: { fullName: true } }, transaction: { select: { transactionCode: true } },
    },
  });
  const pending = await prisma.cellContribution.count({ where: { status: 'PENDING_CONFIRMATION' } });
  res.json({
    generatedAt: new Date().toISOString(),
    totals: { target, raised, balance: Math.max(0, target - raised), pct: pct(raised, target), pending },
    cells: [...byCell.values()].sort((a, b) => a.name.localeCompare(b.name)),
    feed: feed.map((c) => ({
      id: c.id, name: c.member?.fullName ?? c.contributorName ?? 'Not stated', cell: c.cell.name, harambee: c.harambee?.title ?? 'General',
      amount: Number(c.amount), paidAt: c.paidAt, code: c.mpesaCode ?? c.transaction?.transactionCode ?? c.method,
    })),
  });
});

harambeeRoutes.get('/pending', async (_req, res) => {
  const rows = await prisma.cellContribution.findMany({
    where: { status: 'PENDING_CONFIRMATION' }, orderBy: { createdAt: 'desc' }, take: 100,
    include: { cell: { select: { name: true } }, harambee: { select: { title: true } }, member: { select: { fullName: true } } },
  });
  res.json(rows.map((r) => ({
    id: r.id, receiptNo: r.receiptNo, name: r.member?.fullName ?? r.contributorName ?? 'Not stated', cell: r.cell.name,
    harambee: r.harambee?.title ?? 'General', amount: Number(r.amount), method: r.method, code: r.mpesaCode, selfRecorded: r.selfRecorded,
    paidAt: r.paidAt, mine: r.recordedById === res.locals.user.id,
  })));
});

harambeeRoutes.get('/report.pdf', async (req, res) => {
  const hid = typeof req.query.harambeeId === 'string' ? req.query.harambeeId : '';
  const list = await prisma.harambee.findMany({
    where: { status: { in: ['OPEN', 'CLOSED'] }, ...(hid ? { id: hid } : {}) },
    include: {
      cell: true,
      contributions: {
        where: { status: 'POSTED' }, orderBy: { paidAt: 'asc' },
        include: { member: { select: { fullName: true } }, transaction: { select: { transactionCode: true } } },
      },
    },
    orderBy: [{ cell: { name: 'asc' } }, { createdAt: 'asc' }],
  });
  if (!list.length) throw new HttpError(404, 'No harambee to report on');
  await audit(res.locals.user.id, 'HARAMBEE_REPORT', 'Harambee', hid || undefined);

  const nameOf = (c: any) => c.member?.fullName ?? c.contributorName ?? 'Not stated';
  const stats = list.map((h) => {
    const raised = cents(h.contributions) / 100, target = Number(h.targetAmount);
    const people = new Set(h.contributions.map((c) => c.memberId ?? c.contributorName ?? 'unknown')).size;
    return { h, raised, target, balance: Math.max(0, target - raised), people };
  });
  const totalT = stats.reduce((t, s) => t + s.target, 0), totalR = stats.reduce((t, s) => t + s.raised, 0);

  const doc = new PDFDocument({ size: 'A4', margins: { top: 40, left: 40, right: 40, bottom: 130 } });
  res.type('application/pdf').attachment('harambee-contributions-report.pdf');
  doc.pipe(res);
  doc.fillColor('#14324A').fontSize(17).text('Crater SDA Church');
  doc.fontSize(13).text('Prayer cell harambee contributions report');
  doc.fontSize(9).fillColor('#486581').text(`Generated ${stamp(new Date())}. Confirmed contributions only.`).moveDown();
  doc.fillColor('#14324A').fontSize(11)
    .text(`Overall: raised ${kes(totalR)} of ${kes(totalT)} (${pct(totalR, totalT)}%). Balance ${kes(Math.max(0, totalT - totalR))}.`).moveDown(0.6);

  drawTable(doc, [
    { title: 'Prayer cell', width: 110 }, { title: 'Harambee', width: 120 }, { title: 'Target', width: 70, align: 'right' },
    { title: 'Raised', width: 70, align: 'right' }, { title: 'Balance', width: 70, align: 'right' },
    { title: '%', width: 30, align: 'right' }, { title: 'People', width: 45, align: 'right' },
  ], stats.map((s) => [
    s.h.cell.name, s.h.title, s.target.toLocaleString('en-KE'), s.raised.toLocaleString('en-KE'),
    s.balance.toLocaleString('en-KE'), String(pct(s.raised, s.target)), String(s.people),
  ]), { total: ['Total', '', totalT.toLocaleString('en-KE'), totalR.toLocaleString('en-KE'), Math.max(0, totalT - totalR).toLocaleString('en-KE'), String(pct(totalR, totalT)), ''] });

  for (const s of stats) {
    if (doc.y > doc.page.height - doc.page.margins.bottom - 90) doc.addPage(); else doc.moveDown(0.8);
    doc.fillColor('#1F6F6B').fontSize(13).text(`${s.h.cell.name}: ${s.h.title}`);
    doc.fillColor('#14324A').fontSize(10)
      .text(`Target ${kes(s.target)}   |   Raised ${kes(s.raised)} (${pct(s.raised, s.target)}%)   |   Balance ${kes(s.balance)}`)
      .text(`Members who participated: ${s.people}   |   Contributions: ${s.h.contributions.length}`).moveDown(0.6);
    if (!s.h.contributions.length) { doc.text('No confirmed contributions yet.'); continue; }
    const rows = [...s.h.contributions].sort((a, b) => nameOf(a).localeCompare(nameOf(b)) || +a.paidAt - +b.paidAt);
    drawTable(doc, [
      { title: 'Full name', width: 190 }, { title: 'Reference', width: 110 },
      { title: 'Amount (KES)', width: 90, align: 'right' }, { title: 'Date', width: 125 },
    ], rows.map((c) => [nameOf(c), c.mpesaCode ?? c.transaction?.transactionCode ?? c.method, Number(c.amount).toLocaleString('en-KE'), stamp(c.paidAt)]));
    doc.fontSize(10).fillColor('#14324A').text(`Cell total: ${kes(s.raised)}`);
  }

  doc.end();
});