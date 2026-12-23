import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import type { Response } from 'express';
import type { Prisma, ChurchGift } from '../generated/prisma';
import { prisma } from './prisma';
import { drawTable } from './pdfTable';
import { makeToken, verifyUrl } from './verify';
import { messageMember } from '../services/messenger';

type Db = Prisma.TransactionClient;
export type Fund = { label: string; account: string };
const DEFAULT_FUNDS: Fund[] = [{ label: 'Tithe', account: 'TITHE' }, { label: 'Offering', account: 'OFFERING' }, { label: 'Church budget', account: 'BUDGET' }];

/** Church accounts on the paybill. The Treasurer can change them. */
export async function churchFunds(): Promise<Fund[]> {
  try {
    const s = await prisma.setting.findUnique({ where: { key: 'CHURCH_ACCOUNTS' } });
    const v = s ? JSON.parse(s.value) : null;
    if (Array.isArray(v) && v.length) return v.map((a: any) => ({ label: String(a.label), account: String(a.account) }));
  } catch { /* use the defaults */ }
  return DEFAULT_FUNDS;
}
export const fundLabel = (funds: Fund[], code: string) => funds.find((f) => f.account === code)?.label ?? (code === 'GENERAL' ? 'General' : code);

/** One writer at a time per M-Pesa code or bank reference, until the transaction ends. */
export const lockRef = (db: Db, ref: string) => db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'ref:' + ref}))`;
export async function refTaken(db: Db, ref: string) {
  return !!(await db.cellContribution.findUnique({ where: { mpesaCode: ref } })) || !!(await db.churchGift.findUnique({ where: { reference: ref } }));
}
export async function nextNo(db: Db, key: string, prefix: string) {
  const seq = await db.sequence.upsert({ where: { key }, create: { key, value: 1 }, update: { value: { increment: 1 } } });
  return `${prefix}-${String(seq.value).padStart(6, '0')}`;
}

/** Voids a hand-typed entry that the real payment record replaces, and frees its reference. */
export async function supersede(db: Db, kind: 'cell' | 'church', id: string, ref: string) {
  const data = { status: 'VOIDED' as const, voidReason: `Replaced by the payment record for ${ref}`, voidedAt: new Date() };
  if (kind === 'cell') await db.cellContribution.update({ where: { id }, data: { ...data, mpesaCode: null } });
  else await db.churchGift.update({ where: { id }, data: { ...data, reference: null } });
}

type Tx = { id: string; transactionCode: string; amount: unknown; paidAt: Date; payerName: string | null; msisdn: string | null };
/** Posts a received payment to a church fund exactly once. Returns the gift id. */
export async function postChurchGift(db: Db, tx: Tx, fund: string, by: string | null, memberId?: string | null, bank = false) {
  const code = tx.transactionCode;
  const cellRow = await db.cellContribution.findUnique({ where: { mpesaCode: code } });
  if (cellRow && !cellRow.transactionId) await supersede(db, 'cell', cellRow.id, code);
  const manual = await db.churchGift.findUnique({ where: { reference: code } });
  if (manual && manual.status !== 'VOIDED' && !manual.transactionId && Number(manual.amount) === Number(tx.amount)) {
    await db.churchGift.update({ where: { id: manual.id }, data: { fund, transactionId: tx.id, status: 'POSTED', paidAt: tx.paidAt } });
    return manual.id;
  }
  if (manual) await supersede(db, 'church', manual.id, code);
  let member = memberId ?? null;
  if (!member && tx.msisdn) {
    const found = await db.member.findMany({ where: { phone: tx.msisdn }, select: { id: true }, take: 2 });
    if (found.length === 1) member = found[0].id;
  }
  const name = member ? (await db.member.findUnique({ where: { id: member } }))?.fullName : null;
  const gift = await db.churchGift.create({
    data: {
      receiptNo: await nextNo(db, 'CHURCH_RECEIPT', 'CSDA-CH'), fund, memberId: member, contributorName: name ?? tx.payerName,
      payerPhone: tx.msisdn, amount: Number(tx.amount), method: bank ? 'BANK' : 'MPESA', reference: code, transactionId: tx.id,
      paidAt: tx.paidAt, recordedById: by,
    },
  });
  return gift.id;
}

export async function sendGiftReceipt(id: string) {
  const g = await prisma.churchGift.findUnique({ where: { id } });
  if (!g?.memberId || g.status !== 'POSTED') return;
  await messageMember(g.memberId, 'receipt', { amount: Number(g.amount).toLocaleString(), cell: fundLabel(await churchFunds(), g.fund), receipt: g.receiptNo },
    { related: ['ChurchGift', g.id], once: true });
}

export const kes = (n: unknown) => `KES ${Number(n ?? 0).toLocaleString('en-KE')}`;
export const eatDay = (d: Date) => d.toLocaleDateString('en-GB', { timeZone: 'Africa/Nairobi', day: '2-digit', month: 'short', year: 'numeric' });

export function startPdf(res: Response, file: string, title: string, sub: string) {
  const doc = new PDFDocument({ size: 'A4', margins: { top: 40, left: 40, right: 40, bottom: 130 } });
  res.type('application/pdf').attachment(file);
  doc.pipe(res);
  doc.font('Helvetica-Bold').fontSize(15).fillColor('#14324A').text('Crater SDA Church');
  doc.fontSize(12).text(title).font('Helvetica').fontSize(9).fillColor('#486581').text(sub).moveDown();
  doc.fillColor('#14324A').fontSize(10);
  return doc;
}

export async function churchReceiptPdf(res: Response, g: ChurchGift) {
  const qr = await QRCode.toBuffer(verifyUrl(makeToken('R', g.receiptNo)), { margin: 1, width: 220 });
  Object.assign(res.locals, { qr, qrCaption: 'Scan to verify this receipt' });
  const doc = startPdf(res, `${g.receiptNo}.pdf`, 'CHURCH GIVING RECEIPT', `Receipt ${g.receiptNo}`);
  drawTable(doc, [{ title: 'Detail', width: 160 }, { title: '', width: 355 }], [
    ['Date', eatDay(g.paidAt)], ['Received from', g.contributorName ?? 'Not stated'], ['For', fundLabel(await churchFunds(), g.fund)],
    ['Amount', kes(g.amount)], ['Paid by', g.method === 'BANK' ? 'Bank' : g.method === 'CASH' ? 'Cash' : 'M-Pesa'], ['Reference', g.reference ?? '-'],
  ]);
  doc.end();
}
