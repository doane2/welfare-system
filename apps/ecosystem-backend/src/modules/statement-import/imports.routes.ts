import { Router } from 'express';
import { createHash } from 'crypto';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { authenticate, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';
import { readTable } from '../../services/tables';
import type { Prisma } from '../../generated/prisma';

export const importRoutes = Router();
const clerk = [authenticate, requireRole('CHURCH_CLERK')];
const treasurer = [authenticate, requireRole('TREASURER')];
const key = (s: string) => s.replace(/\s+/g, '').toUpperCase();

async function next(db: Prisma.TransactionClient, name: string) {
  return (await db.sequence.upsert({ where: { key: name }, create: { key: name, value: 1 }, update: { value: { increment: 1 } } })).value;
}
function when(s: string) {
  const iso = s.match(/(\d{4})-(\d\d)-(\d\d)/);
  const local = s.match(/(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})/);
  const [y, m, d] = iso ? iso.slice(1) : local ? [local[3], local[2], local[1]] : [];
  const time = s.match(/\d{1,2}:\d\d(:\d\d)?/)?.[0] ?? '12:00';
  const date = new Date(`${y}-${m?.padStart(2, '0')}-${d?.padStart(2, '0')}T${time.padStart(time.length > 5 ? 8 : 5, '0')}+03:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}
async function post(db: Prisma.TransactionClient, tx: { id: string; amount: unknown; paidAt: Date; payerName: string | null }, cellId: string, bank: boolean, by: string) {
  const no = await next(db, 'RECEIPT');
  await db.cellContribution.create({
    data: {
      receiptNo: `CSDA-R-${String(no).padStart(6, '0')}`, cellId, transactionId: tx.id, amount: Number(tx.amount),
      method: bank ? 'BANK' : 'MPESA', paidAt: tx.paidAt, contributorName: tx.payerName, recordedById: by,
    },
  });
}

importRoutes.post('/members', ...clerk, async (req, res) => {
  const { name, data, commit, consent } = req.body ?? {};
  if (commit && !consent) throw new HttpError(400, 'Confirm that the church holds these members’ consent');
  const table = await readTable(String(name), Buffer.from(String(data), 'base64'), {
    fullName: ['fullname', 'name', 'names', 'membername'],
    phone: ['phone', 'phonenumber', 'phoneno', 'mobile', 'mobilenumber', 'telephone', 'contact'],
    cell: ['prayercell', 'cell', 'cellname'],
  }, ['fullName', 'phone']);
  const cells = await prisma.prayerCell.findMany({ where: { status: 'ACTIVE' }, include: { aliases: true } });
  const by = res.locals.user.id;
  const rows = [];
  for (const r of table.filter((x) => x.fullName)) {
    const phone = r.phone.replace(/\D/g, '').replace(/^0/, '254').replace(/^(?=[17]\d{8}$)/, '254');
    const cell = cells.find((c) => key(c.name) === key(r.cell) || c.aliases.some((a) => a.alias === key(r.cell)));
    let status = !/^254[17]\d{8}$/.test(phone) ? 'bad phone' : r.cell && !cell ? 'unknown cell' : 'new';
    if (status === 'new' && await prisma.member.findFirst({ where: { phone, fullName: { equals: r.fullName, mode: 'insensitive' } } }))
      status = 'already registered';
    if (status === 'new' && commit) {
      await prisma.$transaction(async (db) => {
        const no = await next(db, 'MEMBER');
        await db.member.create({
          data: {
            membershipNo: `CSDA-${String(no).padStart(4, '0')}`, fullName: r.fullName, phone, status: 'ACTIVE',
            consentAt: new Date(), verifiedById: by, verifiedAt: new Date(),
            cells: cell ? { create: { cellId: cell.id } } : undefined,
          },
        });
      });
      status = 'imported';
    }
    rows.push({ label: `${r.fullName} ${r.phone} ${r.cell}`, status });
  }
  if (commit) await audit(by, 'MEMBER_IMPORT', 'Member', undefined, { file: String(name) });
  res.json(rows);
});

importRoutes.post('/statement/:kind', ...treasurer, async (req, res) => {
  const bank = req.params.kind === 'bank';
  const { name, data, commit } = req.body ?? {};
  const table = await readTable(String(name), Buffer.from(String(data), 'base64'), {
    code: ['receiptno', 'transactionid', 'reference', 'referenceno', 'transactionreference', 'ref'],
    date: ['completiontime', 'transactiondate', 'date', 'valuedate'],
    amount: ['paidin', 'credit', 'moneyin', 'creditamount', 'deposits'],
    account: ['acno', 'accountnumber', 'billrefnumber'],
    details: ['details', 'description', 'narrative', 'particulars', 'transactiondetails'],
    payer: ['otherpartyinfo'], state: ['transactionstatus'], balance: ['balance'],
  }, bank ? ['date', 'amount'] : ['code', 'date', 'amount']);
  const aliases = await prisma.cellAccountAlias.findMany({ where: { cell: { status: 'ACTIVE' } } });
  const by = res.locals.user.id;
  const rows = [];
  for (const r of table) {
    const amount = Number(r.amount.replace(/,/g, ''));
    const paidAt = when(r.date);
    if (!(amount > 0) || !paidAt || (r.state && !/completed/i.test(r.state)) || (!bank && !r.code)) continue;
    const code = r.code || 'BANK-' + createHash('sha256').update(`${r.date}|${amount}|${r.details}|${r.balance}`).digest('hex').slice(0, 20);
    const match = bank ? undefined : aliases.find((a) => a.alias === key(r.account));
    let status = match ? 'matched' : 'unmatched';
    if (await prisma.mpesaTransaction.findUnique({ where: { transactionCode: code } })) status = 'already imported';
    else if (commit) {
      await prisma.$transaction(async (db) => {
        const tx = await db.mpesaTransaction.create({
          data: {
            transactionCode: code, shortcode: process.env.ECO_MPESA_SHORTCODE || 'STATEMENT', amount, paidAt,
            payerName: r.payer || r.details || null, accountRef: r.account || null, normalizedRef: key(r.account) || null,
            source: 'STATEMENT', route: match ? 'CELL' : 'UNMATCHED', raw: { ...r, bank },
          },
        });
        if (match) await post(db, tx, match.cellId, bank, by);
      });
    }
    rows.push({ label: `${code} ${r.date} KES ${amount} ${r.account}`, status });
  }
  if (commit) await audit(by, 'STATEMENT_IMPORT', 'MpesaTransaction', undefined, { file: String(name) });
  res.json(rows);
});

importRoutes.get('/unmatched', ...treasurer, async (_req, res) => {
  res.json({
    payments: await prisma.mpesaTransaction.findMany({ where: { route: 'UNMATCHED' }, orderBy: { paidAt: 'desc' }, take: 200 }),
    cells: await prisma.prayerCell.findMany({ where: { status: 'ACTIVE' }, select: { id: true, name: true } }),
  });
});

importRoutes.post('/unmatched/:id', ...treasurer, async (req, res) => {
  const id = String(req.params.id);
  const cellId = String(req.body?.cellId ?? '');
  const reason = String(req.body?.reason ?? '').trim();
  const by = res.locals.user.id;
  if (!reason) throw new HttpError(400, 'A reason is required');
  await prisma.$transaction(async (db) => {
    const { count } = await db.mpesaTransaction.updateMany({
      where: { id, route: 'UNMATCHED' },
      data: { route: cellId ? 'CELL' : 'IGNORED', resolvedById: by, resolvedAt: new Date(), resolveReason: reason },
    });
    if (!count) throw new HttpError(409, 'Already dealt with');
    const tx = await db.mpesaTransaction.findUniqueOrThrow({ where: { id } });
    if (cellId) await post(db, tx, cellId, !!(tx.raw as any).bank, by);
    await audit(by, cellId ? 'PAYMENT_ALLOCATE' : 'PAYMENT_IGNORE', 'MpesaTransaction', id, { reason }, db);
  });
  res.json({ ok: true });
});