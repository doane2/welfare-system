import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { drawTable } from '../../lib/pdfTable';
import { authenticate, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';
import { sendReceipt } from '../../services/receiptNotice';
import { churchFunds, churchReceiptPdf, eatDay, fundLabel, kes, lockRef, nextNo, refTaken, sendGiftReceipt, startPdf } from '../../lib/giving';

export const givingRoutes = Router();
givingRoutes.use(authenticate, requireRole('MEMBER', 'CELL_LEADER', 'CELL_SECRETARY'));

const kenyan = (p: string) => p.replace(/\D/g, '').replace(/^0/, '254').replace(/^(?=[17]\d{8}$)/, '254');
const last9 = (p?: string | null) => (p ?? '').replace(/\D/g, '').slice(-9);
const qs = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
const sum = (rows: { amount: number }[]) => rows.reduce((t, r) => t + Math.round(r.amount * 100), 0) / 100;

const manualLimit = rateLimit({
  windowMs: 60 * 60_000, limit: 15,
  keyGenerator: (_req, res) => String(res.locals.user.id),
  message: { error: 'Too many entries. Try again later.' },
});

// A member records a payment already made: M-Pesa code or bank reference.
givingRoutes.post('/manual', manualLimit, async (req, res) => {
  const user = res.locals.user;
  if (!user.memberId) throw new HttpError(400, 'Your account is not linked to a member record. Ask the Church Clerk.');
  const b = req.body ?? {};
  const church = b.target === 'church';
  const method = b.method === 'BANK' ? ('BANK' as const) : ('MPESA' as const);
  const code = String(b.reference ?? '').replace(/\s+/g, '').toUpperCase();
  if (method === 'MPESA' && !/^[A-Z0-9]{10}$/.test(code)) throw new HttpError(400, 'Enter the 10-character M-Pesa code from your confirmation message');
  if (method === 'BANK' && !/^[A-Z0-9/-]{5,30}$/.test(code)) throw new HttpError(400, 'Enter the bank reference (5 to 30 letters and numbers)');
  const amountText = String(b.amount ?? '').trim();
  const amount = Number(amountText);
  if (!/^\d+(\.\d{1,2})?$/.test(amountText) || amount < 1 || amount > 10_000_000) throw new HttpError(400, 'Enter a valid amount');
  const phone = kenyan(String(b.phone ?? ''));
  if (!/^254[17]\d{8}$/.test(phone)) throw new HttpError(400, 'Enter a valid phone number');

  const member = await prisma.member.findUnique({ where: { id: user.memberId } });
  if (!member || member.status !== 'ACTIVE') throw new HttpError(400, 'Your membership is not active');
  const name = String(b.name ?? '').trim().slice(0, 120) || member.fullName;

  let cellId = '', harambeeId: string | null = null, fund = '';
  if (church) {
    fund = (await churchFunds()).find((f) => f.account === b.fund)?.account ?? '';
    if (!fund) throw new HttpError(400, 'Choose what you are giving to');
  } else {
    cellId = String(b.cellId ?? '');
    if (!(await prisma.prayerCell.findFirst({ where: { id: cellId, status: 'ACTIVE', memberships: { some: { memberId: member.id, leftAt: null } } } })))
      throw new HttpError(400, 'Choose your prayer cell');
    harambeeId = String(b.harambeeId ?? '') || null;
    if (harambeeId && !(await prisma.harambee.findFirst({ where: { id: harambeeId, cellId, status: 'OPEN' } }))) throw new HttpError(400, 'Choose an open harambee');
  }

  let paidAt = new Date();
  if (b.paidOn) {
    const d = new Date(`${String(b.paidOn)}T12:00:00+03:00`);
    if (Number.isNaN(d.getTime())) throw new HttpError(400, 'Choose the date you paid');
    paidAt = d > new Date() ? new Date() : d;
  }

  const taken = 'That reference has already been recorded. It is in your history if it is yours.';
  const made = await prisma.$transaction(async (db) => {
    await lockRef(db, code);
    if (await refTaken(db, code)) throw new HttpError(409, taken);
    const tx = await db.mpesaTransaction.findUnique({ where: { transactionCode: code }, include: { contribution: true } });
    if (tx) {
      if (tx.contribution || (await db.churchGift.findUnique({ where: { transactionId: tx.id } }))) throw new HttpError(409, taken);
      if (tx.route !== 'UNMATCHED') throw new HttpError(409, 'That reference belongs to a payment for another account. Ask the Church Treasurer.');
      if (Math.round(Number(tx.amount) * 100) !== Math.round(amount * 100)) throw new HttpError(400, 'The amount does not match that reference. Check your message and try again.');
    }
    // Posts at once only when we already hold the payment and it came from the same phone.
    const verified = !!tx?.msisdn && last9(phone) === last9(tx.msisdn);
    const status = verified ? ('POSTED' as const) : ('PENDING_CONFIRMATION' as const);
    const common = {
      memberId: member.id, contributorName: name, amount, method, status, payerPhone: phone, selfRecorded: true,
      recordedById: user.id, paidAt: verified && tx ? tx.paidAt : paidAt, transactionId: verified && tx ? tx.id : null,
    };
    const row = church
      ? await db.churchGift.create({ data: { ...common, receiptNo: await nextNo(db, 'CHURCH_RECEIPT', 'CSDA-CH'), fund, reference: code } })
      : await db.cellContribution.create({ data: { ...common, receiptNo: await nextNo(db, 'RECEIPT', 'CSDA-R'), cellId, harambeeId, mpesaCode: code } });
    if (verified && tx) await db.mpesaTransaction.update({ where: { id: tx.id }, data: { route: church ? 'CHURCH' : 'CELL', resolvedById: user.id, resolvedAt: new Date(), resolveReason: 'Member recorded this payment' } });
    await audit(user.id, 'MANUAL_GIFT_RECORD', church ? 'ChurchGift' : 'CellContribution', row.id, { code, status }, db);
    return { id: row.id, receiptNo: row.receiptNo, status };
  });
  if (made.status === 'POSTED') (church ? sendGiftReceipt(made.id) : sendReceipt(made.id)).catch((e) => console.error(e.message));
  res.status(201).json(made);
});

async function history(user: any, kind: string, from?: string, to?: string) {
  if (!user.memberId) return [];
  const day = /^\d{4}-\d{2}-\d{2}$/;
  const paidAt: { gte?: Date; lte?: Date } = {};
  if (from) { if (!day.test(from)) throw new HttpError(400, 'Choose a valid start date'); paidAt.gte = new Date(`${from}T00:00:00+03:00`); }
  if (to) { if (!day.test(to)) throw new HttpError(400, 'Choose a valid end date'); paidAt.lte = new Date(`${to}T23:59:59.999+03:00`); }
  const where = { memberId: user.memberId, status: { not: 'VOIDED' as const }, ...(from || to ? { paidAt } : {}) };
  if (kind === 'church') {
    const funds = await churchFunds();
    return (await prisma.churchGift.findMany({ where, orderBy: { paidAt: 'desc' }, take: 2000 })).map((r) => ({
      id: r.id, date: r.paidAt, receiptNo: r.receiptNo, code: r.reference, method: r.method, amount: Number(r.amount), purpose: fundLabel(funds, r.fund), status: r.status,
    }));
  }
  const rows = await prisma.cellContribution.findMany({
    where, include: { cell: { select: { name: true } }, harambee: { select: { title: true } }, transaction: { select: { transactionCode: true } } },
    orderBy: { paidAt: 'desc' }, take: 2000,
  });
  return rows.map((r) => ({
    id: r.id, date: r.paidAt, receiptNo: r.receiptNo, code: r.mpesaCode ?? r.transaction?.transactionCode ?? null, method: r.method,
    amount: Number(r.amount), purpose: `${r.cell.name}: ${r.harambee?.title ?? 'General'}`, status: r.status,
  }));
}

givingRoutes.get('/statement', async (req, res) => {
  const rows = await history(res.locals.user, String(req.query.kind ?? 'cell'), qs(req.query.from), qs(req.query.to));
  res.json({ rows, count: rows.length, total: sum(rows.filter((r) => r.status === 'POSTED')), pending: sum(rows.filter((r) => r.status === 'PENDING_CONFIRMATION')) });
});

givingRoutes.get('/statement.pdf', async (req, res) => {
  const u = res.locals.user;
  const member = u.memberId ? await prisma.member.findUnique({ where: { id: u.memberId } }) : null;
  if (!member) throw new HttpError(404, 'No member record is linked to your account');
  const kind = req.query.kind === 'church' ? 'church' : 'cell';
  const from = qs(req.query.from), to = qs(req.query.to);
  const rows = await history(u, kind, from, to);
  const doc = startPdf(res, `${kind}-giving-statement.pdf`, kind === 'church' ? 'Church giving statement (tithe, offering and funds)' : 'Prayer cell giving statement',
    `${member.fullName} (${member.membershipNo})  |  ${from ?? 'From the beginning'} to ${to ?? 'today'}  |  Printed ${eatDay(new Date())}`);
  if (!rows.length) doc.text('No contributions in this period.');
  else drawTable(doc, [
    { title: 'Date', width: 68 }, { title: 'Receipt', width: 90 }, { title: 'Reference', width: 80 }, { title: 'For', width: 135 },
    { title: 'Amount', width: 80, align: 'right' }, { title: 'Status', width: 62 },
  ], rows.map((r) => [eatDay(r.date), r.receiptNo, r.code ?? r.method, r.purpose, kes(r.amount), r.status === 'POSTED' ? 'Confirmed' : 'Pending']),
  { total: ['Confirmed total', '', '', '', kes(sum(rows.filter((r) => r.status === 'POSTED'))), ''] });
  doc.moveDown().fontSize(8).text('Pending entries are not counted until an officer confirms them.');
  doc.end();
});

givingRoutes.get('/receipts/:id', async (req, res) => {
  const g = await prisma.churchGift.findUnique({ where: { id: String(req.params.id) } });
  if (!g || g.status !== 'POSTED' || !res.locals.user.memberId || g.memberId !== res.locals.user.memberId) throw new HttpError(404, 'Receipt not found');
  await churchReceiptPdf(res, g);
});
