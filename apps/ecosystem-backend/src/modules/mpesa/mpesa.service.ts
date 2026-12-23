import 'dotenv/config';
import { prisma } from '../../lib/prisma';
import { HttpError } from '../../middleware/errorHandler';
import { matchAccount } from '../../lib/accountMatcher';
import { memberByPhone, sendReceipt } from '../../services/receiptNotice';
import { churchFunds, lockRef, postChurchGift, sendGiftReceipt, supersede } from '../../lib/giving';

const v = (name: string) => process.env[name]?.trim() ?? '';
export const key = (s: string) => s.replace(/[^a-z0-9]/gi, '').toUpperCase();
const live = ['live', 'production'].includes(v('ECO_MPESA_ENV').toLowerCase());

export const config = {
  live,
  base: live ? 'https://api.safaricom.co.ke' : 'https://sandbox.safaricom.co.ke',
  consumerKey: v('ECO_MPESA_CONSUMER_KEY'),
  consumerSecret: v('ECO_MPESA_CONSUMER_SECRET'),
  shortcode: v('ECO_MPESA_SHORTCODE'),
  // Sandbox uses a different shortcode for STK Push than for C2B. Leave empty in production.
  stkShortcode: v('ECO_MPESA_STK_SHORTCODE') || v('ECO_MPESA_SHORTCODE'),
  passkey: v('ECO_MPESA_PASSKEY'),
  callbackBase: v('ECO_MPESA_CALLBACK_BASE_URL').replace(/\/+$/, ''),
  callbackSecret: v('ECO_MPESA_CALLBACK_SECRET'),
  forwardUrl: v('ECO_WELFARE_FORWARD_URL'),
  forwardSecret: v('ECO_WELFARE_FORWARD_SECRET'),
  tallyRefs: (v('ECO_TALLY_ACCOUNT_REFS') || 'PANEL26').split(',').map(key),
};
const forwarding = () => !!(config.forwardUrl && config.forwardSecret);

export const stkReady = () => !!(config.consumerKey && config.consumerSecret && config.stkShortcode
  && config.passkey && config.callbackBase && config.callbackSecret.length >= 16);

// Daraja rejects callback URLs that contain the provider's name, hence /api/pay.
export const callbackUrl = (kind: 'stk' | 'validation' | 'confirmation') =>
  `${config.callbackBase}/api/pay/callback/${encodeURIComponent(config.callbackSecret)}/${kind}`;

export async function daraja(path: string, body: unknown): Promise<any> {
  const basic = Buffer.from(`${config.consumerKey}:${config.consumerSecret}`).toString('base64');
  const auth = await fetch(`${config.base}/oauth/v1/generate?grant_type=client_credentials`,
    { headers: { Authorization: `Basic ${basic}` }, signal: AbortSignal.timeout(30_000) });
  if (!auth.ok) throw new HttpError(502, 'Could not sign in to M-Pesa');
  const { access_token } = (await auth.json()) as { access_token: string };
  const res = await fetch(config.base + path, {
    method: 'POST',
    headers: { Authorization: `Bearer ${access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error('Daraja error', res.status, data);
    throw new HttpError(502, 'M-Pesa did not accept the request');
  }
  return data;
}

// Daraja timestamps are East Africa Time, yyyyMMddHHmmss.
export const eatStamp = () => new Date(Date.now() + 3 * 3_600_000).toISOString().replace(/\D/g, '').slice(0, 14);
export const fromStamp = (s: unknown) => {
  const m = String(s).match(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)$/);
  return m ? new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}+03:00`) : new Date();
};

export type Payment = {
  code: string; amount: number; paidAt: Date; source: 'C2B' | 'STK'; shortcode: string;
  accountRef: string; raw: any; msisdn?: string; payerName?: string;
  cellId?: string; harambeeId?: string | null; memberId?: string | null; fund?: string;
};

async function routeFor(p: Payment) {
  if (p.fund) return { route: 'CHURCH' as const, fund: p.fund };
  if (p.cellId) return { route: 'CELL' as const, cellId: p.cellId };
  const ref = key(p.accountRef);
  const hit = await matchAccount(p.accountRef);
  if (hit && 'fund' in hit) return { route: 'CHURCH' as const, fund: hit.fund };
  if (hit) { p.harambeeId = hit.harambeeId; return { route: 'CELL' as const, cellId: hit.cellId }; }
  if (config.tallyRefs.includes(ref)) return { route: 'TALLY' as const };
  if (ref && forwarding()) {
    try {
      const found = await prisma.$queryRaw<{ member_number: string }[]>`
        SELECT * FROM eco_bridge.find_welfare_member(${''}::text, ${p.accountRef.trim()}::text)`;
      if (found.length === 1) return { route: 'WELFARE' as const, welfareRef: found[0].member_number };
    } catch (e) {
      console.error('Welfare lookup failed:', (e as Error).message);
    }
  }
  return { route: 'UNMATCHED' as const };
}

// Stores a payment exactly once. A repeated transaction code changes nothing.
export async function record(p: Payment) {
  const { route, cellId, welfareRef, fund } = await routeFor(p);
  if (cellId && !p.memberId) p.memberId = await memberByPhone(cellId, p.msisdn ?? '');
  let contributionId = '', giftId = '';
  try {
    await prisma.$transaction(async (db) => {
      await lockRef(db, p.code);
      const tx = await db.mpesaTransaction.create({
        data: {
          transactionCode: p.code, shortcode: p.shortcode, amount: p.amount, paidAt: p.paidAt,
          msisdn: p.msisdn ?? null, payerName: p.payerName ?? null,
          accountRef: p.accountRef || null, normalizedRef: key(p.accountRef) || null,
          source: p.source, route, raw: welfareRef ? { ...p.raw, welfareRef } : p.raw,
        },
      });
      if (fund) { giftId = await postChurchGift(db, tx, fund, null, p.memberId); return; }
      if (cellId) {
        const gift = await db.churchGift.findUnique({ where: { reference: p.code } });
        if (gift) await supersede(db, 'church', gift.id, p.code);
      }
      // A member may already have recorded this payment by its M-Pesa code. Link it instead of counting it twice.
      const manual = route === 'CELL' || route === 'UNMATCHED'
        ? await db.cellContribution.findFirst({ where: { mpesaCode: p.code, transactionId: null, status: { not: 'VOIDED' } } }) : null;
      if (manual && Number(manual.amount) === p.amount && (!cellId || manual.cellId === cellId)) {
        if (!cellId) await db.mpesaTransaction.update({ where: { id: tx.id }, data: { route: 'CELL' } });
        await db.cellContribution.update({
          where: { id: manual.id },
          data: { transactionId: tx.id, status: 'POSTED', paidAt: p.paidAt, ...(!manual.harambeeId && p.harambeeId ? { harambeeId: p.harambeeId } : {}) },
        });
        if (manual.status !== 'POSTED') contributionId = manual.id;
        return;
      }
      if (!cellId) return;
      if (manual) await supersede(db, 'cell', manual.id, p.code);
      const seq = await db.sequence.upsert({
        where: { key: 'RECEIPT' }, create: { key: 'RECEIPT', value: 1 }, update: { value: { increment: 1 } },
      });
      const created = await db.cellContribution.create({
        data: {
          receiptNo: `CSDA-R-${String(seq.value).padStart(6, '0')}`, cellId, transactionId: tx.id, mpesaCode: p.code,
          amount: p.amount, method: 'MPESA', paidAt: p.paidAt, contributorName: p.payerName ?? null,
          harambeeId: p.harambeeId ?? null, memberId: p.memberId ?? null,
        },
      });
      contributionId = created.id;
    });
  } catch (e) {
    if (await prisma.mpesaTransaction.findUnique({ where: { transactionCode: p.code } })) return { duplicate: true };
    throw e;
  }
  if (contributionId) sendReceipt(contributionId).catch((e) => console.error(e.message));
  if (giftId) sendGiftReceipt(giftId).catch((e) => console.error(e.message));
  if (route === 'WELFARE') forward(p.code).catch((e) => console.error(e.message));
  return { duplicate: false };
}

export async function forward(code: string) {
  const tx = await prisma.mpesaTransaction.findUnique({ where: { transactionCode: code } });
  if (!tx || tx.route !== 'WELFARE' || tx.forwardedAt || !forwarding()) return;
  const { welfareRef, ...body } = tx.raw as Record<string, any>;
  try {
    const res = await fetch(config.forwardUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forward-secret': config.forwardSecret },
      body: JSON.stringify({ ...body, BillRefNumber: welfareRef ?? body.BillRefNumber }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) throw new Error(`Welfare answered ${res.status}`);
    await prisma.mpesaTransaction.update({ where: { id: tx.id }, data: { forwardedAt: new Date(), forwardError: null } });
  } catch (e) {
    await prisma.mpesaTransaction.update({ where: { id: tx.id }, data: { forwardError: (e as Error).message } });
  }
}

export function startForwardRetry() {
  if (!forwarding()) return;
  const run = async () => {
    const waiting = await prisma.mpesaTransaction.findMany({
      where: { route: 'WELFARE', forwardedAt: null }, orderBy: { createdAt: 'asc' }, take: 50,
    });
    for (const tx of waiting) await forward(tx.transactionCode);
  };
  const safe = () => { run().catch((e) => console.error('Forward retry failed:', e.message)); };
  safe();
  setInterval(safe, 5 * 60_000).unref();
}
