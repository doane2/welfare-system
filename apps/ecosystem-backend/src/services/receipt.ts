import { Router } from 'express';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { prisma } from '../lib/prisma';
import { authenticate } from '../middleware/auth';
import { HttpError } from '../middleware/errorHandler';
import { makeToken, verifyUrl } from '../lib/verify';

export const receiptRoutes = Router();
receiptRoutes.get('/:id', authenticate, async (req, res) => {
  const u = res.locals.user;
  const c = await prisma.cellContribution.findUnique({ where: { id: String(req.params.id) }, include: { cell: true, harambee: true, transaction: true } });
  const allowed = c && !u.mustChangePassword && ((u.memberId && c.memberId === u.memberId) ||
    u.roles.some((r: any) => r.role === 'TREASURER' || (r.cellId === c.cellId && r.role.startsWith('CELL_'))));
  if (!c || !allowed || c.status !== 'POSTED') throw new HttpError(404, 'Receipt not found');
  const qr = await QRCode.toBuffer(verifyUrl(makeToken('R', c.receiptNo)), { margin: 1, width: 220 });
  const doc = new PDFDocument({ size: 'A5', margin: 40 });
  res.type('application/pdf').attachment(`${c.receiptNo}.pdf`);
  Object.assign(res.locals, { qr, qrCaption: 'Scan to verify this receipt' });
  doc.pipe(res);
  doc.rect(0, 0, doc.page.width, 8).fill('#c99a2e');
  doc.fillColor('#102a43').fontSize(17).text('Crater SDA Church', 40, 30).fontSize(11).fillColor('#486581').text(`${c.cell.name} Prayer Cell`).moveDown(0.8);
  doc.fontSize(13).fillColor('#102a43').text(`PRAYER CELL RECEIPT ${c.receiptNo}`).moveDown(0.6).fontSize(11);
  const row = (k: string, v: string) => doc.fillColor('#627d98').text(k, { continued: true }).fillColor('#102a43').text(`  ${v}`);
  row('Date:', c.paidAt.toLocaleDateString('en-GB', { timeZone: 'Africa/Nairobi', dateStyle: 'long' }));
  row('Received from:', c.contributorName ?? 'Not stated');
  row('Amount:', `KES ${Number(c.amount).toLocaleString()}`);
  row('For:', c.harambee?.title ?? 'General');
  row('Paid by:', c.method + (c.transaction ? ` (${c.transaction.transactionCode})` : ''));

  doc.end();
});
