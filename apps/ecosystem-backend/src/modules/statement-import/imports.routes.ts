import { Router } from 'express';
import { createHash } from 'crypto';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { authenticate, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';
import { memberByPhone, sendFor } from '../../services/receiptNotice';
import { readTable } from '../../services/tables';
import { churchFunds, postChurchGift } from '../../lib/giving';
import { matchAccount } from '../../lib/accountMatcher';
import type { Prisma } from '../../generated/prisma';
import { assertUnique, nameKey } from '../../lib/unique';
import { NOTICE_VERSION } from '../../lib/consent';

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
async function post(db: Prisma.TransactionClient, tx: { id: string; amount: unknown; paidAt: Date; payerName: string | null }, cellId: string, bank: boolean, by: string, harambeeId: string | null = null) {
  // A member may already have recorded this payment by its M-Pesa code. Link it instead of counting it twice.
  const code = (await db.mpesaTransaction.findUnique({ where: { id: tx.id }, select: { transactionCode: true } }))?.transactionCode;
  const manual = code ? await db.cellContribution.findFirst({ where: { mpesaCode: code, transactionId: null, status: { not: 'VOIDED' } } }) : null;
  if (manual && Number(manual.amount) === Number(tx.amount)) {
    await db.cellContribution.update({ where: { id: manual.id }, data: { transactionId: tx.id, status: 'POSTED', paidAt: tx.paidAt, cellId, ...(!manual.harambeeId && harambeeId ? { harambeeId } : {}) } });
    return;
  }
  const no = await next(db, 'RECEIPT');
  const memberId = await memberByPhone(cellId, tx.payerName ?? '');
  await db.cellContribution.create({
    data: {
      receiptNo: `CSDA-R-${String(no).padStart(6, '0')}`, cellId, harambeeId, transactionId: tx.id, amount: Number(tx.amount),
      memberId, method: bank ? 'BANK' : 'MPESA', paidAt: tx.paidAt, contributorName: tx.payerName, recordedById: by,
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
  if (table.length > 1500) throw new HttpError(400, 'Import up to 1,500 rows at a time');
  const cells = await prisma.prayerCell.findMany({ where: { status: 'ACTIVE' }, include: { aliases: true } });

  // A phone number or full name may belong to one member only (any status), and may appear once in the file.
  const existing = await prisma.member.findMany({ select: { membershipNo: true, fullName: true, phone: true } });
  const phones = new Map<string, string>(), names = new Map<string, string>();
  for (const m of existing) { if (m.phone) phones.set(m.phone, m.membershipNo); names.set(nameKey(m.fullName), m.membershipNo); }
  const seenP = new Map<string, number>(), seenN = new Map<string, number>();

  const by = res.locals.user.id;
  const rows = [];
  let n = 0;
  for (const r of table.filter((x) => x.fullName)) {
    const row = ++n;
    const fullName = r.fullName.trim().replace(/\s+/g, ' ');
    const nk = nameKey(fullName);
    const phone = r.phone.replace(/\D/g, '').replace(/^0/, '254').replace(/^(?=[17]\d{8}$)/, '254');
    const cell = cells.find((c) => key(c.name) === key(r.cell) || c.aliases.some((a) => a.alias === key(r.cell)));
    let status = !/^254[17]\d{8}$/.test(phone) ? 'bad phone' : r.cell && !cell ? 'unknown cell' : 'new';
    if (status === 'new') {
      const why =
        (phones.has(phone) && `Phone used by ${phones.get(phone)}`) ||
        (names.has(nk) && `Name already registered as ${names.get(nk)}`) ||
        (seenP.has(phone) && `Phone repeated at row ${seenP.get(phone)}`) ||
        (seenN.has(nk) && `Name repeated at row ${seenN.get(nk)}`) || '';
      if (why) status = `duplicate: ${why}`;
      else { seenP.set(phone, row); seenN.set(nk, row); }
    }
    if (status === 'new' && commit) {
      try {
        await prisma.$transaction(async (db) => {
          await assertUnique({ fullName, phone }, undefined, db);
          const no = await next(db, 'MEMBER');
          const created = await db.member.create({
            data: {
              membershipNo: `CSDA-${String(no).padStart(4, '0')}`, fullName, phone, status: 'ACTIVE',
              consentAt: new Date(), verifiedById: by, verifiedAt: new Date(),
              cells: cell ? { create: { cellId: cell.id } } : undefined,
              history: { create: { toStatus: 'ACTIVE', reason: 'Register import', changedById: by } },
            },
          });
          await db.consentRecord.create({ data: { memberId: created.id, purpose: 'RECORDS', granted: true, noticeVersion: NOTICE_VERSION, source: 'IMPORT', recordedById: by } });
        }, { isolationLevel: 'Serializable' });
        status = 'imported';
      } catch (e) {
        status = e instanceof HttpError ? `duplicate: ${e.message}` : 'could not import';
      }
    }
    rows.push({ label: `${fullName} ${r.phone} ${r.cell}`, status });
  }
  if (commit) await audit(by, 'MEMBER_IMPORT', 'Member', undefined, { file: String(name), rows: rows.length, imported: rows.filter((x) => x.status === 'imported').length });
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
  }, bank ? ['date', 'amount'] : ['code', 'date', 'amount'], String(req.body?.password ?? ''));
  const aliases = await prisma.cellAccountAlias.findMany({ where: { cell: { status: 'ACTIVE' } } });
  const by = res.locals.user.id;
  const funds = await churchFunds();
  const rows = [];
  for (const r of table) {
    const amount = Number(r.amount.replace(/,/g, ''));
    const paidAt = when(r.date);
    if (!(amount > 0) || !paidAt || (r.state && !/completed/i.test(r.state)) || (!bank && !r.code)) continue;
    const code = r.code || 'BANK-' + createHash('sha256').update(`${r.date}|${amount}|${r.details}|${r.balance}`).digest('hex').slice(0, 20);
    const hit = bank ? null : await matchAccount(r.account);
    const match = hit && 'cellId' in hit ? hit : undefined;
    const fund = hit && 'fund' in hit ? { account: hit.fund } : undefined;
    let status = match || fund ? 'matched' : 'unmatched';
    if (await prisma.mpesaTransaction.findUnique({ where: { transactionCode: code } })) status = 'already imported';
    else if (commit) {
      await prisma.$transaction(async (db) => {
        const tx = await db.mpesaTransaction.create({
          data: {
            transactionCode: code, shortcode: process.env.ECO_MPESA_SHORTCODE || 'STATEMENT', amount, paidAt,
            payerName: r.payer || r.details || null, accountRef: r.account || null, normalizedRef: key(r.account) || null,
            source: 'STATEMENT', route: match ? 'CELL' : fund ? 'CHURCH' : 'UNMATCHED', raw: { ...r, bank },
          },
        });
        if (match) await post(db, tx, match.cellId, bank, by, match.harambeeId);
        if (fund) await postChurchGift(db, tx, fund.account, by, null, bank);
      });
    }
    if (commit && status === 'matched') sendFor({ transactionCode: code }).catch((e) => console.error(e.message));
    rows.push({ label: `${code} ${r.date} KES ${amount} ${r.account}`, status });
  }
  if (commit) await audit(by, 'STATEMENT_IMPORT', 'MpesaTransaction', undefined, { file: String(name) });
  res.json(rows);
});

importRoutes.get('/unmatched', ...treasurer, async (_req, res) => {
  res.json({
    payments: await prisma.mpesaTransaction.findMany({ where: { route: 'UNMATCHED' }, orderBy: { paidAt: 'desc' }, take: 200 }),
    cells: await prisma.prayerCell.findMany({ where: { status: 'ACTIVE' }, select: { id: true, name: true } }),
    funds: await churchFunds(),
  });
});

importRoutes.post('/unmatched/:id', ...treasurer, async (req, res) => {
  const id = String(req.params.id);
  const cellId = String(req.body?.cellId ?? '');
  const reason = String(req.body?.reason ?? '').trim();
  const by = res.locals.user.id;
  if (!reason) throw new HttpError(400, 'A reason is required');
  const fund = cellId.startsWith('fund:') ? cellId.slice(5) : '';
  if (fund && !(await churchFunds()).some((x) => x.account === fund)) throw new HttpError(400, 'Choose a fund');
  await prisma.$transaction(async (db) => {
    const { count } = await db.mpesaTransaction.updateMany({
      where: { id, route: 'UNMATCHED' },
      data: { route: fund ? 'CHURCH' : cellId ? 'CELL' : 'IGNORED', resolvedById: by, resolvedAt: new Date(), resolveReason: reason },
    });
    if (!count) throw new HttpError(409, 'Already dealt with');
    const tx = await db.mpesaTransaction.findUniqueOrThrow({ where: { id } });
    if (fund) await postChurchGift(db, tx, fund, by, null, !!(tx.raw as any).bank);
    else if (cellId) await post(db, tx, cellId, !!(tx.raw as any).bank, by);
    await audit(by, cellId ? 'PAYMENT_ALLOCATE' : 'PAYMENT_IGNORE', 'MpesaTransaction', id, { reason }, db);
  });
  if (cellId) sendFor({ id }).catch((e) => console.error(e.message));
  res.json({ ok: true });
});