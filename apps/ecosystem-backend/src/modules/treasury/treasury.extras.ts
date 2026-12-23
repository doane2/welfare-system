import { Router } from 'express';
import { randomUUID } from 'crypto';
import PDFDocument from 'pdfkit';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { HttpError } from '../../middleware/errorHandler';
import { drawTable } from '../../lib/pdfTable';
import { boardApprovedIds } from '../board/approved';

export const extras = Router();
const has = (u: any, ...r: string[]) => u.roles.some((x: any) => r.includes(x.role));
const officer = (u: any) => has(u, 'TREASURER', 'CHURCH_ADMIN', 'CHURCH_CLERK');
const leads = (u: any, id: string) => u.roles.some((r: any) => r.role === 'DEPARTMENT_LEADER' && r.departmentId === id);
const yearOf = (v: unknown) => { const y = Number(v); if (!Number.isInteger(y) || y < 2020 || y > 2100) throw new HttpError(400, 'Enter a year'); return y; };
const span = (y: number) => ({ gte: new Date(Date.UTC(y, 0, 1)), lt: new Date(Date.UTC(y + 1, 0, 1)) });
export const boardLimit = async () => {
  const s = await prisma.setting.findUnique({ where: { key: 'TREASURY_BOARD_LIMIT' } });
  return s?.value ? Number(s.value) : null;
};

async function owner(u: any, kind: string, id: string) {
  const departmentId = kind === 'budget'
    ? (await prisma.budget.findUniqueOrThrow({ where: { id } })).departmentId
    : kind === 'request'
      ? (await prisma.financialRequest.findUniqueOrThrow({ where: { id }, include: { budgetItem: { include: { budget: true } } } })).budgetItem.budget.departmentId
      : null;
  if (!departmentId || !(officer(u) || leads(u, departmentId))) throw new HttpError(403, 'Not allowed');
  return { departmentId, entity: kind === 'budget' ? 'Budget' : 'FinancialRequest' };
}
extras.get('/docs/:kind/:id', async (req, res) => {
  const { kind, id } = req.params as Record<string, string>;
  const { entity } = await owner(res.locals.user, kind, id);
  res.json(await prisma.document.findMany({ where: { entity, entityId: id }, orderBy: { createdAt: 'asc' }, select: { id: true, title: true } }));
});
extras.post('/docs/:kind/:id', async (req, res) => {
  const { kind, id } = req.params as Record<string, string>, u = res.locals.user;
  const { entity, departmentId } = await owner(u, kind, id);
  if (!(has(u, 'TREASURER') || leads(u, departmentId))) throw new HttpError(403, 'Not allowed');
  const mimeType = String(req.body?.mimeType), data = Buffer.from(String(req.body?.data ?? ''), 'base64');
  if (!['application/pdf', 'image/png', 'image/jpeg'].includes(mimeType)) throw new HttpError(400, 'Upload a PDF, PNG or JPG');
  if (!data.length || data.length > 3 * 1024 * 1024) throw new HttpError(400, 'Files must be 3 MB or smaller');
  const title = String(req.body?.title ?? 'file').slice(0, 160);
  const doc = await prisma.document.create({ data: { title, entity, entityId: id, mimeType, data, sizeBytes: data.length, fileKey: `db:treasury/${randomUUID()}`, uploadedById: u.id, isConfidential: true } });
  await audit(u.id, 'TREASURY_DOCUMENT_ADD', entity, id, { title });
  res.json({ id: doc.id });
});
extras.get('/file/:docId', async (req, res) => {
  const f = await prisma.document.findUniqueOrThrow({ where: { id: String(req.params.docId) } });
  if (!f.data || !['Budget', 'FinancialRequest'].includes(f.entity ?? '')) throw new HttpError(404, 'File not found');
  await owner(res.locals.user, f.entity === 'Budget' ? 'budget' : 'request', f.entityId!);
  res.type(f.mimeType).attachment(f.title).send(Buffer.from(f.data));
});

extras.get('/income', async (req, res) => {
  if (!officer(res.locals.user)) throw new HttpError(403, 'Not allowed');
  res.json(await prisma.income.findMany({ where: { receivedOn: span(yearOf(req.query.year)) }, orderBy: { receivedOn: 'desc' } }));
});
extras.post('/income', async (req, res) => {
  const u = res.locals.user, b = req.body ?? {};
  if (!has(u, 'TREASURER')) throw new HttpError(403, 'Only the Treasurer records income');
  const amount = Number(b.amount), receivedOn = new Date(String(b.receivedOn));
  const category = String(b.category ?? '').trim(), reference = String(b.reference ?? '').trim().toUpperCase();
  if (!(amount > 0 && amount < 1e9) || Number.isNaN(receivedOn.getTime()) || !category || !reference) throw new HttpError(400, 'Fill in date, category, amount and reference');
  const row = await prisma.income.create({ data: { receivedOn, category, reference, amount, method: String(b.method) as 'MPESA' | 'CASH' | 'BANK', description: String(b.description ?? '').trim() || null, recordedById: u.id } });
  await audit(u.id, 'INCOME_ADD', 'Income', row.id);
  res.json(row);
});
extras.post('/income/:id/void', async (req, res) => {
  const u = res.locals.user, reason = String(req.body?.reason ?? '').trim();
  if (!has(u, 'TREASURER') || !reason) throw new HttpError(403, 'The Treasurer and a reason are required');
  await prisma.income.update({ where: { id: String(req.params.id) }, data: { voidReason: reason, voidedAt: new Date() } });
  await audit(u.id, 'INCOME_VOID', 'Income', String(req.params.id), { reason });
  res.json({ ok: true });
});
extras.post('/board-limit', async (req, res) => {
  const u = res.locals.user, value = String(req.body?.limit ?? '').trim();
  if (!has(u, 'CHURCH_ADMIN')) throw new HttpError(403, 'Only the Church Administrator sets this');
  if (value && !(Number(value) >= 0)) throw new HttpError(400, 'Enter an amount');
  await prisma.setting.upsert({ where: { key: 'TREASURY_BOARD_LIMIT' }, create: { key: 'TREASURY_BOARD_LIMIT', value, updatedById: u.id }, update: { value, updatedById: u.id } });
  await audit(u.id, 'BOARD_LIMIT_SET', 'Setting', 'TREASURY_BOARD_LIMIT', { value });
  res.json({ ok: true });
});

extras.get('/report.pdf', async (req, res) => {
  const u = res.locals.user, year = yearOf(req.query.year);
  const budgets = await prisma.budget.findMany({
    where: { financialYear: { year }, ...(officer(u) ? {} : { departmentId: { in: u.roles.map((r: any) => r.departmentId).filter(Boolean) } }), ...(has(u, 'TREASURER') && !has(u, 'CHURCH_ADMIN', 'CHURCH_CLERK') ? { id: { in: await boardApprovedIds() } } : {}) },
    include: { department: true, items: { include: { requests: { include: { disbursement: true } } } } },
    orderBy: { department: { name: 'asc' } },
  });
  const kes = (n: unknown) => `KES ${Number(n ?? 0).toLocaleString('en-KE')}`;
  const doc = new PDFDocument({ size: 'A4', margins: { top: 40, left: 40, right: 40, bottom: 130 } });
  res.type('application/pdf').attachment(`treasury-${year}.pdf`);
  doc.pipe(res);
  doc.fillColor('#14324A').fontSize(17).text(`Crater SDA Church: Treasury report ${year}`);
  for (const b of budgets) {
    if (doc.y > doc.page.height - 200) doc.addPage();
    doc.moveDown(0.5).fillColor('#14324A').fontSize(12).text(`${b.department.name} (${b.status.toLowerCase().replace(/_/g, ' ')})`).moveDown(0.3);
    const paidOf = (i: (typeof b.items)[number]) => i.requests.reduce((t, r) => t + Number(r.disbursement?.amount ?? 0), 0);
    drawTable(doc, [
      { title: 'Category', width: 200 }, { title: 'Requested', width: 105, align: 'right' },
      { title: 'Approved', width: 105, align: 'right' }, { title: 'Paid', width: 105, align: 'right' },
    ], b.items.map((i) => [i.category, kes(i.requestedAmount), kes(i.approvedAmount), kes(paidOf(i))]), {
      total: ['Total', kes(b.items.reduce((t, i) => t + Number(i.requestedAmount), 0)),
        kes(b.items.reduce((t, i) => t + Number(i.approvedAmount ?? 0), 0)), kes(b.items.reduce((t, i) => t + paidOf(i), 0))],
    });
    const paid = b.items.flatMap((i) => i.requests.filter((r) => r.disbursement));
    if (paid.length) drawTable(doc, [
      { title: 'Reference', width: 90 }, { title: 'Purpose', width: 215 }, { title: 'Paid by', width: 110 }, { title: 'Amount', width: 100, align: 'right' },
    ], paid.map((r) => [r.reference, r.purpose, `${r.disbursement!.method} ${r.disbursement!.paymentRef}`, kes(r.disbursement!.amount)]));
  }
  if (officer(u)) {
    const income = await prisma.income.findMany({ where: { receivedOn: span(year), voidedAt: null }, orderBy: { receivedOn: 'asc' } });
    doc.moveDown(0.5).fillColor('#14324A').fontSize(12).text('Income').moveDown(0.3);
    drawTable(doc, [
      { title: 'Date', width: 80 }, { title: 'Category', width: 180 }, { title: 'Reference', width: 130 }, { title: 'Amount', width: 125, align: 'right' },
    ], income.map((r) => [r.receivedOn.toISOString().slice(0, 10), r.category, r.reference, kes(r.amount)]),
    { total: ['Total', '', '', kes(income.reduce((t, r) => t + Number(r.amount), 0))] });
  }

  doc.end();
  await audit(u.id, 'TREASURY_REPORT', 'FinancialYear', String(year));
});