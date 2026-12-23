import { Router } from 'express';
import { createHash } from 'crypto';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { authenticate, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';
import { readTable } from '../../services/tables';

export const reconcileRoutes = Router();
reconcileRoutes.use(authenticate, requireRole('TREASURER'));
const key = (s: string) => s.replace(/\s+/g, '').toUpperCase();
const cap = <T,>(xs: T[]) => xs.slice(0, 200);
function when(s: string) {
  const iso = s.match(/(\d{4})-(\d\d)-(\d\d)/);
  const local = s.match(/(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})/);
  const [y, m, d] = iso ? iso.slice(1) : local ? [local[3], local[2], local[1]] : [];
  const time = s.match(/\d{1,2}:\d\d(:\d\d)?/)?.[0] ?? '12:00';
  const date = new Date(`${y}-${m?.padStart(2, '0')}-${d?.padStart(2, '0')}T${time.padStart(time.length > 5 ? 8 : 5, '0')}+03:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

reconcileRoutes.post('/', async (req, res) => {
  const { name, data, kind, save } = req.body ?? {};
  if (!name || !data) throw new HttpError(400, 'Choose a statement file');
  const bank = kind === 'bank';
  const buf = Buffer.from(String(data), 'base64');
  const sha = createHash('sha256').update(buf).digest('hex');
  const table = await readTable(String(name), buf, {
    code: ['receiptno', 'transactionid', 'reference', 'referenceno', 'transactionreference', 'ref'],
    date: ['completiontime', 'transactiondate', 'date', 'valuedate'],
    amount: ['paidin', 'credit', 'moneyin', 'creditamount', 'deposits'],
    account: ['acno', 'accountnumber', 'billrefnumber'],
    details: ['details', 'description', 'narrative', 'particulars', 'transactiondetails'],
    state: ['transactionstatus'], balance: ['balance'],
  }, bank ? ['date', 'amount'] : ['code', 'date', 'amount'], String(req.body?.password ?? ''));
  const aliases = await prisma.cellAccountAlias.findMany({ where: { cell: { status: 'ACTIVE' } }, include: { cell: { select: { name: true } } } });
  type Row = { code: string; paidAt: Date; amount: number; account: string };
  const rows: Row[] = [];
  for (const r of table) {
    const amount = Number(r.amount.replace(/,/g, ''));
    const paidAt = when(r.date);
    if (!(amount > 0) || !paidAt || (r.state && !/completed/i.test(r.state)) || (!bank && !r.code)) continue;
    const code = r.code || 'BANK-' + createHash('sha256').update(`${r.date}|${amount}|${r.details}|${r.balance}`).digest('hex').slice(0, 20);
    rows.push({ code, paidAt, amount, account: r.account });
  }
  if (!rows.length) throw new HttpError(400, 'No completed payments were found in that file');
  const counts = new Map<string, number>(), seen = new Map<string, Row>();
  for (const r of rows) { counts.set(r.code, (counts.get(r.code) ?? 0) + 1); if (!seen.has(r.code)) seen.set(r.code, r); }
  const duplicateList = [...counts].filter(([, n]) => n > 1).map(([code, count]) => ({ code, count }));
  const unique = [...seen.values()];
  const existing = new Map((await prisma.mpesaTransaction.findMany({ where: { transactionCode: { in: unique.map((u) => u.code) } } })).map((e) => [e.transactionCode, e]));
  const recorded: Row[] = [], newList: any[] = [], mismatchedList: any[] = [];
  for (const u of unique) {
    const e = existing.get(u.code);
    if (!e) newList.push({ code: u.code, paidAt: u.paidAt, amount: u.amount, account: u.account, cell: bank ? null : aliases.find((a) => a.alias === key(u.account))?.cell.name ?? null });
    else if (Math.abs(Number(e.amount) - u.amount) > 0.001) mismatchedList.push({ code: u.code, statement: u.amount, system: Number(e.amount) });
    else recorded.push(u);
  }
  const times = unique.map((u) => +u.paidAt);
  const periodStart = new Date(Math.min(...times)), periodEnd = new Date(Math.max(...times));
  const inPeriod = await prisma.mpesaTransaction.findMany({
    where: { paidAt: { gte: periodStart, lte: periodEnd }, transactionCode: bank ? { startsWith: 'BANK-' } : { not: { startsWith: 'BANK-' } } },
    orderBy: { paidAt: 'asc' },
  });
  const missingList = inPeriod.filter((t) => !seen.has(t.transactionCode)).map((t) => ({ code: t.transactionCode, paidAt: t.paidAt, amount: Number(t.amount), account: t.accountRef, route: t.route }));
  const sum = (xs: number[]) => Math.round(xs.reduce((a, b) => a + Math.round(b * 100), 0)) / 100;
  const previous = await prisma.reconciliationRun.findFirst({ where: { fileSha256: sha }, orderBy: { createdAt: 'desc' } });
  const result = {
    kind: bank ? 'bank' : 'mpesa', fileName: String(name), fileSha256: sha, periodStart, periodEnd, rows: unique.length,
    recorded: recorded.length, newItems: newList.length, missing: missingList.length, mismatched: mismatchedList.length, duplicates: duplicateList.length,
    newUnmatched: newList.filter((n) => !bank && !n.cell).length,
    unresolvedInSystem: await prisma.mpesaTransaction.count({ where: { route: 'UNMATCHED' } }),
    statementTotal: sum(unique.map((u) => u.amount)), systemTotal: sum(inPeriod.map((t) => Number(t.amount))),
    previous: previous ? { at: previous.createdAt, fileName: previous.fileName } : null,
    newList: cap(newList), missingList: cap(missingList), mismatchedList: cap(mismatchedList), duplicateList: cap(duplicateList),
  };
  if (save) {
    const run = await prisma.reconciliationRun.create({
      data: {
        kind: result.kind, fileName: result.fileName, fileSha256: sha, periodStart, periodEnd, rows: result.rows, newItems: result.newItems,
        recorded: result.recorded, missing: result.missing, mismatched: result.mismatched, duplicates: result.duplicates,
        statementTotal: result.statementTotal, systemTotal: result.systemTotal, createdById: res.locals.user.id,
        summary: { newList: result.newList, missingList: result.missingList, mismatchedList: result.mismatchedList, duplicateList: result.duplicateList } as any,
      },
    });
    await audit(res.locals.user.id, 'RECONCILE_SAVE', 'ReconciliationRun', run.id, { rows: result.rows, missing: result.missing });
  }
  res.json(result);
});

reconcileRoutes.get('/history', async (_req, res) => {
  const runs = await prisma.reconciliationRun.findMany({
    orderBy: { createdAt: 'desc' }, take: 20,
    select: { id: true, kind: true, fileName: true, createdAt: true, rows: true, newItems: true, recorded: true, missing: true, mismatched: true, duplicates: true, statementTotal: true, systemTotal: true },
  });
  res.json(runs.map((r) => ({ ...r, statementTotal: Number(r.statementTotal), systemTotal: Number(r.systemTotal) })));
});
