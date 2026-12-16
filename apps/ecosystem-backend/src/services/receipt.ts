import { Router } from 'express';
import PDFDocument from 'pdfkit';
import { prisma } from '../lib/prisma';
import { authenticate } from '../middleware/auth';
import { HttpError } from '../middleware/errorHandler';

export const receiptRoutes = Router();
receiptRoutes.get('/:id', authenticate, async (req, res) => {
  const u = res.locals.user;
  const c = await prisma.cellContribution.findUnique({ where: { id: String(req.params.id) }, include: { cell: true, harambee: true } });
  const allowed = c && !u.mustChangePassword && ((u.memberId && c.memberId === u.memberId) ||
    u.roles.some((r: any) => r.role === 'TREASURER' || (r.cellId === c.cellId && r.role.startsWith('CELL_'))));
  if (!c || !allowed || c.status !== 'POSTED') throw new HttpError(404, 'Receipt not found');
  const doc = new PDFDocument({ size: 'A5', margin: 40 });
  res.type('application/pdf').attachment(`${c.receiptNo}.pdf`);
  doc.pipe(res);
  doc.fontSize(15).text('Crater SDA Church').fontSize(11).text(`${c.cell.name} Prayer Cell`).moveDown();
  doc.text(`Receipt: ${c.receiptNo}`).text(`Date: ${c.paidAt.toLocaleDateString('en-GB', { timeZone: 'Africa/Nairobi' })}`);
  doc.text(`Received from: ${c.contributorName ?? 'Not stated'}`).text(`Amount: KES ${Number(c.amount).toLocaleString()}`);
  doc.text(`For: ${c.harambee?.title ?? 'General'}`).text(`Paid by: ${c.method}`).moveDown(2);
  doc.fontSize(8).text('Powered and Maintained by Doane BrightPath Digital');
  doc.end();
});