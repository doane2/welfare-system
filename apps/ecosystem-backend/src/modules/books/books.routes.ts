import { Router } from 'express';
import { randomUUID } from 'crypto';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { drawTable } from '../../lib/pdfTable';
import { authenticate, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';
import { churchFunds, churchReceiptPdf, eatDay, fundLabel, kes, lockRef, nextNo, sendGiftReceipt, startPdf } from '../../lib/giving';

export const booksRoutes = Router();
booksRoutes.use(authenticate, requireRole('TREASURER', 'CHURCH_ADMIN'));

const CATEGORIES = ['SALARY', 'MAINTENANCE', 'UTILITIES', 'MINISTRY', 'WELFARE_SUPPORT', 'REMITTANCE', 'OTHER'];
const has = (u: any, r: string) => u.roles.some((x: any) => x.role === r);
const text = (v: unknown, max = 300) => String(v ?? '').trim().slice(0, max);
const cents = (n: unknown) => Math.round(Number(n ?? 0) * 100);
const total = (rows: { amount: unknown }[]) => rows.reduce((t, r) => t + cents(r.amount), 0) / 100;
const words = (s: string) => { const t = s.toLowerCase().replace(/_/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1); };
function period(q: any) {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' });
  const ok = (v: unknown, d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : d);
  const from = ok(q.from, `${today.slice(0, 4)}-01-01`), to = ok(q.to, today);
  return {
    from, to, label: `${from} to ${to}`,
    at: { gte: new Date(`${from}T00:00:00+03:00`), lte: new Date(`${to}T23:59:59.999+03:00`) },
    days: { gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) },
  };
}
const closedTo = async () => (await prisma.setting.findUnique({ where: { key: 'BOOKS_CLOSED_TO' } }))?.value ?? '';
async function mustBeOpen(day: Date) {
  const c = await closedTo();
  if (c && day.toISOString().slice(0, 10) <= c) throw new HttpError(409, `The books are closed up to ${c}`);
}

async function summary(q: any) {
  const p = period(q);
  const [funds, gifts, spent, income, paidOut, cell] = await Promise.all([
    churchFunds(),
    prisma.churchGift.findMany({ where: { status: 'POSTED', paidAt: { lte: p.at.lte } }, select: { fund: true, amount: true, paidAt: true } }),
    prisma.expense.findMany({ where: { status: 'APPROVED', paidOn: { lte: p.days.lte } }, select: { fund: true, amount: true, paidOn: true } }),
    prisma.income.findMany({ where: { voidedAt: null, receivedOn: { lte: p.days.lte } }, select: { amount: true, receivedOn: true } }),
    prisma.disbursement.findMany({ where: { paidAt: { lte: p.at.lte } }, select: { amount: true, paidAt: true } }),
    prisma.cellContribution.findMany({ where: { status: 'POSTED', paidAt: p.at }, select: { amount: true } }),
  ]);
  const ins = [...gifts.map((g) => ({ fund: g.fund, amount: g.amount, at: g.paidAt, from: p.at.gte })), ...income.map((i) => ({ fund: 'GENERAL', amount: i.amount, at: i.receivedOn, from: p.days.gte }))];
  const outs = [...spent.map((e) => ({ fund: e.fund, amount: e.amount, at: e.paidOn, from: p.days.gte })), ...paidOut.map((d) => ({ fund: 'GENERAL', amount: d.amount, at: d.paidAt, from: p.at.gte }))];
  const codes = [...new Set([...funds.map((f) => f.account), 'GENERAL', ...ins.map((x) => x.fund), ...outs.map((x) => x.fund)])];
  const rows = codes.map((code) => {
    const i = ins.filter((x) => x.fund === code), o = outs.filter((x) => x.fund === code);
    return {
      code, label: fundLabel(funds, code),
      received: total(i.filter((x) => x.at >= x.from)), spent: total(o.filter((x) => x.at >= x.from)),
      balance: (cents(total(i)) - cents(total(o))) / 100,
    };
  });
  return {
    from: p.from, to: p.to, funds: rows, cellGiving: total(cell), closedTo: await closedTo(),
    received: total(rows.map((r) => ({ amount: r.received }))), spent: total(rows.map((r) => ({ amount: r.spent }))),
    balance: total(rows.map((r) => ({ amount: r.balance }))),
    pendingGifts: await prisma.churchGift.count({ where: { status: 'PENDING_CONFIRMATION' } }),
    pendingExpenses: await prisma.expense.count({ where: { status: 'PENDING' } }),
    pendingCell: await prisma.cellContribution.count({ where: { status: 'PENDING_CONFIRMATION' } }),
  };
}
booksRoutes.get('/summary', async (req, res) => { res.json({ ...(await summary(req.query)), accounts: await churchFunds() }); });
booksRoutes.get('/summary.pdf', async (req, res) => {
  const s = await summary(req.query);
  const doc = startPdf(res, 'fund-summary.pdf', 'Church fund summary', `${s.from} to ${s.to}. Balances are up to ${s.to}. Prayer cell money is not included.`);
  drawTable(doc, [{ title: 'Fund', width: 200 }, { title: 'Received', width: 105, align: 'right' }, { title: 'Spent', width: 105, align: 'right' }, { title: 'Balance', width: 105, align: 'right' }],
    s.funds.map((f) => [f.label, kes(f.received), kes(f.spent), kes(f.balance)]), { total: ['Total', kes(s.received), kes(s.spent), kes(s.balance)] });
  doc.end();
});

async function cellRows(q: any) {
  const p = period(q);
  const rows = await prisma.cellContribution.findMany({
    where: { status: 'POSTED', paidAt: p.at }, orderBy: [{ cell: { name: 'asc' } }, { paidAt: 'asc' }],
    include: { cell: { select: { name: true } }, harambee: { select: { title: true } }, transaction: { select: { transactionCode: true } } },
  });
  return {
    p, rows: rows.map((r) => ({
      id: r.id, date: r.paidAt, receiptNo: r.receiptNo, name: r.contributorName ?? 'Not stated', cell: r.cell.name, purpose: r.harambee?.title ?? 'General',
      code: r.mpesaCode ?? r.transaction?.transactionCode ?? r.method, amount: Number(r.amount),
    })),
  };
}
booksRoutes.get('/cell-giving', async (req, res) => { const { rows } = await cellRows(req.query); res.json({ rows: rows.reverse().slice(0, 300), count: rows.length, total: total(rows) }); });
booksRoutes.get('/cell-giving.pdf', async (req, res) => {
  const { p, rows } = await cellRows(req.query);
  const doc = startPdf(res, 'prayer-cell-giving.pdf', 'Prayer cell giving report', `${p.label}. Confirmed entries only.`);
  const names = [...new Set(rows.map((r) => r.cell))];
  drawTable(doc, [{ title: 'Prayer cell', width: 355 }, { title: 'Total', width: 160, align: 'right' }],
    names.map((n) => [n, kes(total(rows.filter((r) => r.cell === n)))]), { total: ['All prayer cells', kes(total(rows))] });
  for (const n of names) {
    const mine = rows.filter((r) => r.cell === n);
    if (doc.y > doc.page.height - 220) doc.addPage();
    doc.moveDown(0.4).fontSize(11).fillColor('#14324A').text(n).moveDown(0.2);
    drawTable(doc, [{ title: 'Date', width: 68 }, { title: 'Receipt', width: 90 }, { title: 'Name', width: 120 }, { title: 'For', width: 90 }, { title: 'Reference', width: 75 }, { title: 'Amount', width: 72, align: 'right' }],
      mine.map((r) => [eatDay(r.date), r.receiptNo, r.name, r.purpose, r.code, kes(r.amount)]), { total: ['Total', '', '', '', '', kes(total(mine))] });
  }
  doc.end();
  await audit(res.locals.user.id, 'CELL_GIVING_REPORT', 'CellContribution', undefined, { period: p.label });
});

async function giftRows(q: any, statuses: ('POSTED' | 'PENDING_CONFIRMATION')[]) {
  const p = period(q), funds = await churchFunds();
  const fund = text(q.fund, 20);
  const rows = await prisma.churchGift.findMany({ where: { status: { in: statuses }, paidAt: p.at, ...(fund ? { fund } : {}) }, orderBy: { paidAt: 'asc' } });
  return {
    p, rows: rows.map((r) => ({
      id: r.id, date: r.paidAt, receiptNo: r.receiptNo, name: r.contributorName ?? 'Not stated', fund: fundLabel(funds, r.fund),
      code: r.reference ?? r.method, method: r.method, amount: Number(r.amount), status: r.status,
    })),
  };
}
booksRoutes.get('/church-giving', async (req, res) => {
  const { rows } = await giftRows(req.query, ['POSTED']);
  const pending = await prisma.churchGift.findMany({ where: { status: 'PENDING_CONFIRMATION' }, orderBy: { createdAt: 'asc' }, take: 200 });
  const funds = await churchFunds();
  res.json({
    rows: rows.reverse().slice(0, 300), count: rows.length, total: total(rows),
    pending: pending.map((r) => ({ id: r.id, name: r.contributorName, fund: fundLabel(funds, r.fund), code: r.reference, method: r.method, amount: Number(r.amount), date: r.paidAt, mine: r.recordedById === res.locals.user.id })),
  });
});
booksRoutes.get('/church-giving.pdf', async (req, res) => {
  const { p, rows } = await giftRows(req.query, ['POSTED']);
  const doc = startPdf(res, 'church-giving.pdf', 'Church giving report (tithe, offering and funds)', `${p.label}. Confirmed entries only.`);
  const names = [...new Set(rows.map((r) => r.fund))];
  drawTable(doc, [{ title: 'Fund', width: 355 }, { title: 'Total', width: 160, align: 'right' }],
    names.map((n) => [n, kes(total(rows.filter((r) => r.fund === n)))]), { total: ['All funds', kes(total(rows))] });
  if (rows.length) drawTable(doc, [{ title: 'Date', width: 68 }, { title: 'Receipt', width: 90 }, { title: 'Name', width: 120 }, { title: 'Fund', width: 90 }, { title: 'Reference', width: 75 }, { title: 'Amount', width: 72, align: 'right' }],
    rows.map((r) => [eatDay(r.date), r.receiptNo, r.name, r.fund, r.code, kes(r.amount)]), { total: ['Total', '', '', '', '', kes(total(rows))] });
  doc.end();
  await audit(res.locals.user.id, 'CHURCH_GIVING_REPORT', 'ChurchGift', undefined, { period: p.label });
});
booksRoutes.get('/church-giving/:id/receipt.pdf', async (req, res) => {
  const g = await prisma.churchGift.findUnique({ where: { id: String(req.params.id) } });
  if (!g || g.status !== 'POSTED') throw new HttpError(404, 'Receipt not found');
  await churchReceiptPdf(res, g);
});
booksRoutes.post('/church-giving/:id/:action', async (req, res) => {
  const { id, action } = req.params as Record<string, string>, u = res.locals.user;
  if (!has(u, 'TREASURER')) throw new HttpError(403, 'Only the Treasurer can do this');
  const g = await prisma.churchGift.findUnique({ where: { id } });
  if (!g || g.status !== 'PENDING_CONFIRMATION') throw new HttpError(409, 'Nothing to confirm');
  if (action === 'confirm') {
    if (g.recordedById === u.id) throw new HttpError(403, 'A second officer must confirm this');
    await prisma.$transaction(async (db) => {
      const tx = g.reference ? await db.mpesaTransaction.findUnique({ where: { transactionCode: g.reference }, include: { contribution: true } }) : null;
      const link = tx && tx.route === 'UNMATCHED' && !tx.contribution && Number(tx.amount) === Number(g.amount) ? tx : null;
      if (link) await db.mpesaTransaction.update({ where: { id: link.id }, data: { route: 'CHURCH', resolvedById: u.id, resolvedAt: new Date(), resolveReason: 'Confirmed church gift' } });
      await db.churchGift.update({ where: { id }, data: { status: 'POSTED', confirmedById: u.id, ...(link ? { transactionId: link.id } : {}) } });
    });
    sendGiftReceipt(id).catch((e) => console.error(e.message));
  } else if (action === 'reject') {
    const reason = text(req.body?.reason);
    if (!reason) throw new HttpError(400, 'A reason is required');
    // The reference is freed so the member can record it again correctly.
    await prisma.churchGift.update({ where: { id }, data: { status: 'VOIDED', reference: null, voidReason: `${reason} (reference ${g.reference})`, voidedById: u.id, voidedAt: new Date() } });
  } else throw new HttpError(404, 'Unknown action');
  await audit(u.id, `CHURCH_GIFT_${action.toUpperCase()}`, 'ChurchGift', id);
  res.json({ ok: true });
});

async function expenseRows(q: any) {
  const p = period(q), category = text(q.category, 30);
  const rows = await prisma.expense.findMany({ where: { paidOn: p.days, ...(category ? { category } : {}) }, orderBy: [{ paidOn: 'desc' }, { createdAt: 'desc' }], take: 2000 });
  return { p, rows };
}
booksRoutes.get('/expenses', async (req, res) => {
  const { rows } = await expenseRows(req.query), u = res.locals.user;
  const funds = await churchFunds();
  const docs = await prisma.document.findMany({ where: { entity: 'Expense', entityId: { in: rows.map((r) => r.id) } }, select: { id: true, entityId: true, title: true } });
  const payees = await prisma.expense.findMany({ distinct: ['payee'], select: { payee: true }, take: 300, orderBy: { payee: 'asc' } });
  res.json({
    categories: CATEGORIES, payees: payees.map((x) => x.payee), canRecord: has(u, 'TREASURER'),
    total: total(rows.filter((r) => r.status === 'APPROVED')),
    rows: rows.map((r) => ({
      ...r, fundName: fundLabel(funds, r.fund), mine: r.recordedById === u.id,
      net: (cents(r.amount) - cents(r.paye) - cents(r.shif) - cents(r.nssf) - cents(r.housing)) / 100,
      proofs: docs.filter((d) => d.entityId === r.id),
    })),
  });
});
booksRoutes.post('/expenses', async (req, res) => {
  const u = res.locals.user, b = req.body ?? {};
  if (!has(u, 'TREASURER')) throw new HttpError(403, 'Only the Treasurer records expenses');
  const category = CATEGORIES.find((c) => c === b.category);
  const funds = await churchFunds();
  const fund = b.fund === 'GENERAL' ? 'GENERAL' : funds.find((f) => f.account === b.fund)?.account;
  const payee = text(b.payee, 120), purpose = text(b.purpose, 500), reference = text(b.reference, 60).toUpperCase();
  const amount = cents(b.amount) / 100;
  const method = ['MPESA', 'BANK', 'CASH'].find((m) => m === b.method) as 'MPESA' | 'BANK' | 'CASH' | undefined;
  const paidOn = new Date(`${String(b.paidOn)}T00:00:00Z`);
  if (!category || !fund || !payee || !purpose || !reference || !method || !(amount > 0 && amount < 1e9) || Number.isNaN(+paidOn))
    throw new HttpError(400, 'Fill in the category, fund, payee, purpose, amount, method, reference and date');
  if (fund === 'TITHE' && category !== 'REMITTANCE') throw new HttpError(400, 'Tithe can only be recorded as a remittance');
  const cut = (v: unknown) => (category === 'SALARY' ? Math.max(0, cents(v)) / 100 : 0);
  const parts = { paye: cut(b.paye), shif: cut(b.shif), nssf: cut(b.nssf), housing: cut(b.housing) };
  if (parts.paye + parts.shif + parts.nssf + parts.housing > amount) throw new HttpError(400, 'Deductions cannot be more than the gross amount');
  await mustBeOpen(paidOn);
  const row = await prisma.$transaction(async (db) => {
    await lockRef(db, `expense:${reference}`);
    if (await db.expense.findFirst({ where: { reference, status: { not: 'VOIDED' } } })) throw new HttpError(409, 'That payment reference is already recorded');
    return db.expense.create({
      data: { voucherNo: await nextNo(db, 'VOUCHER', 'CSDA-PV'), category, fund, payee, payeePhone: text(b.payeePhone, 20) || null, purpose, amount, ...parts, method, reference, paidOn, recordedById: u.id },
    });
  });
  await audit(u.id, 'EXPENSE_RECORD', 'Expense', row.id, { amount });
  res.status(201).json({ id: row.id, voucherNo: row.voucherNo });
});
booksRoutes.post('/expenses/:id/proof', async (req, res) => {
  const u = res.locals.user, id = String(req.params.id);
  if (!has(u, 'TREASURER')) throw new HttpError(403, 'Not allowed');
  await prisma.expense.findUniqueOrThrow({ where: { id } });
  const mimeType = String(req.body?.mimeType), data = Buffer.from(String(req.body?.data ?? ''), 'base64');
  if (!['application/pdf', 'image/png', 'image/jpeg'].includes(mimeType)) throw new HttpError(400, 'Upload a PDF, PNG or JPG');
  if (!data.length || data.length > 3 * 1024 * 1024) throw new HttpError(400, 'Files must be 3 MB or smaller');
  const title = text(req.body?.title, 160) || 'proof';
  await prisma.document.create({ data: { title, entity: 'Expense', entityId: id, mimeType, data, sizeBytes: data.length, fileKey: `db:expense/${randomUUID()}`, uploadedById: u.id, isConfidential: true } });
  await audit(u.id, 'EXPENSE_PROOF_ADD', 'Expense', id, { title });
  res.json({ ok: true });
});
booksRoutes.get('/proof/:docId', async (req, res) => {
  const f = await prisma.document.findFirst({ where: { id: String(req.params.docId), entity: 'Expense' } });
  if (!f?.data) throw new HttpError(404, 'File not found');
  res.type(f.mimeType).attachment(f.title).send(Buffer.from(f.data));
});
booksRoutes.post('/expenses/:id/:action', async (req, res) => {
  const { id, action } = req.params as Record<string, string>, u = res.locals.user;
  const e = await prisma.expense.findUniqueOrThrow({ where: { id } });
  await mustBeOpen(e.paidOn);
  if (action === 'approve') {
    if (e.recordedById === u.id) throw new HttpError(403, 'A different officer must approve this');
    const { count } = await prisma.expense.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'APPROVED', approvedById: u.id, approvedAt: new Date() } });
    if (!count) throw new HttpError(409, 'Nothing to approve');
  } else if (action === 'void') {
    const reason = text(req.body?.reason);
    if (!reason) throw new HttpError(400, 'A reason is required');
    const { count } = await prisma.expense.updateMany({ where: { id, status: { not: 'VOIDED' } }, data: { status: 'VOIDED', voidReason: reason, voidedById: u.id, voidedAt: new Date() } });
    if (!count) throw new HttpError(409, 'Already void');
  } else throw new HttpError(404, 'Unknown action');
  await audit(u.id, `EXPENSE_${action.toUpperCase()}`, 'Expense', id);
  res.json({ ok: true });
});
booksRoutes.get('/expenses.pdf', async (req, res) => {
  const { p, rows } = await expenseRows(req.query);
  const ok = rows.filter((r) => r.status === 'APPROVED').reverse(), funds = await churchFunds();
  const doc = startPdf(res, 'expenditure-report.pdf', 'Expenditure report', `${p.label}. Approved payments only.`);
  const cats = [...new Set(ok.map((r) => r.category))];
  drawTable(doc, [{ title: 'Category', width: 355 }, { title: 'Total', width: 160, align: 'right' }],
    cats.map((c) => [words(c), kes(total(ok.filter((r) => r.category === c)))]), { total: ['All expenditure', kes(total(ok))] });
  if (ok.length) drawTable(doc, [{ title: 'Date', width: 68 }, { title: 'Voucher', width: 88 }, { title: 'Paid to', width: 92 }, { title: 'Purpose', width: 120 }, { title: 'Fund', width: 70 }, { title: 'Amount', width: 77, align: 'right' }],
    ok.map((r) => [eatDay(r.paidOn), r.voucherNo, r.payee, `${words(r.category)}: ${r.purpose}`, fundLabel(funds, r.fund), kes(r.amount)]), { total: ['Total', '', '', '', '', kes(total(ok))] });
  doc.end();
  await audit(res.locals.user.id, 'EXPENSE_REPORT', 'Expense', undefined, { period: p.label });
});
booksRoutes.get('/expenses/:id/voucher.pdf', async (req, res) => {
  const e = await prisma.expense.findUniqueOrThrow({ where: { id: String(req.params.id) } });
  const people = await prisma.user.findMany({ where: { id: { in: [e.recordedById, e.approvedById ?? ''] } }, select: { id: true, fullName: true } });
  const who = (id: string | null) => people.find((x) => x.id === id)?.fullName ?? '-';
  const doc = startPdf(res, `${e.voucherNo}.pdf`, 'PAYMENT VOUCHER', `${e.voucherNo}  |  ${words(e.status)}`);
  const rows = [
    ['Date paid', eatDay(e.paidOn)], ['Paid to', `${e.payee}${e.payeePhone ? ` (${e.payeePhone})` : ''}`], ['Category', words(e.category)],
    ['Purpose', e.purpose], ['Fund', fundLabel(await churchFunds(), e.fund)], ['Method and reference', `${e.method} ${e.reference}`], ['Gross amount', kes(e.amount)],
  ];
  if (e.category === 'SALARY') {
    const net = (cents(e.amount) - cents(e.paye) - cents(e.shif) - cents(e.nssf) - cents(e.housing)) / 100;
    rows.push(['PAYE', kes(e.paye)], ['SHIF', kes(e.shif)], ['NSSF', kes(e.nssf)], ['Housing levy', kes(e.housing)], ['Net pay', kes(net)]);
  }
  rows.push(['Recorded by', who(e.recordedById)], ['Approved by', who(e.approvedById)]);
  drawTable(doc, [{ title: 'Detail', width: 160 }, { title: '', width: 355 }], rows);
  doc.moveDown(2).text('Received by: ______________________      Signature: ______________________');
  doc.end();
});

booksRoutes.post('/close', async (req, res) => {
  const u = res.locals.user, to = String(req.body?.to ?? '');
  if (!has(u, 'CHURCH_ADMIN')) throw new HttpError(403, 'Only the Church Administrator closes the books');
  if (to && !/^\d{4}-\d{2}-\d{2}$/.test(to)) throw new HttpError(400, 'Choose a date');
  await prisma.setting.upsert({ where: { key: 'BOOKS_CLOSED_TO' }, create: { key: 'BOOKS_CLOSED_TO', value: to, updatedById: u.id }, update: { value: to, updatedById: u.id } });
  await audit(u.id, 'BOOKS_CLOSE', 'Setting', 'BOOKS_CLOSED_TO', { to });
  res.json({ ok: true });
});
