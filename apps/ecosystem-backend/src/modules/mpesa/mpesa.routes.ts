import express, { Router, type RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';
import { timingSafeEqual } from 'crypto';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { authenticate } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';
import { churchFunds } from '../../lib/giving';
import { callbackUrl, config, daraja, eatStamp, fromStamp, record, stkReady } from './mpesa.service';

export const payRoutes = Router();
const accepted = { ResultCode: 0, ResultDesc: 'Accepted' };

// ----- Safaricom callbacks: no sign-in, protected by the secret in the URL -----
const guard: RequestHandler = (req, _res, next) => {
  const given = Buffer.from(String(req.params.secret));
  const allowed = (process.env.ECO_MPESA_ALLOWED_IPS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (allowed.length && !allowed.includes(String(req.ip).replace('::ffff:', ''))) throw new HttpError(404, 'Not found');
  const real = Buffer.from(config.callbackSecret);
  if (real.length < 16 || given.length !== real.length || !timingSafeEqual(given, real)) throw new HttpError(404, 'Not found');
  next();
};
const callback = [guard, express.json({ type: '*/*', limit: '50kb' })];

payRoutes.post('/callback/:secret/validation', ...callback, (_req, res) => { res.json(accepted); });

payRoutes.post('/callback/:secret/confirmation', ...callback, async (req, res) => {
  const b = req.body ?? {};
  const code = String(b.TransID ?? '').trim();
  const amount = Number(b.TransAmount);
  if (!code || !(amount > 0) || !config.shortcode || String(b.BusinessShortCode) !== config.shortcode)
    throw new HttpError(400, 'Rejected');
  await record({
    code, amount, source: 'C2B', shortcode: config.shortcode, paidAt: fromStamp(b.TransTime),
    accountRef: String(b.BillRefNumber ?? '').trim(), msisdn: String(b.MSISDN ?? '') || undefined,
    payerName: [b.FirstName, b.MiddleName, b.LastName].filter(Boolean).join(' ') || undefined, raw: b,
  });
  res.json(accepted);
});

payRoutes.post('/callback/:secret/stk', ...callback, async (req, res) => {
  const cb = req.body?.Body?.stkCallback;
  const request = cb?.CheckoutRequestID
    ? await prisma.stkRequest.findUnique({ where: { checkoutRequestId: String(cb.CheckoutRequestID) } }) : null;
  if (!request || request.status === 'SUCCESS') return void res.json(accepted);
  if (Number(cb.ResultCode) !== 0) {
    await prisma.stkRequest.update({
      where: { id: request.id },
      data: { status: 'FAILED', resultCode: Number(cb.ResultCode), resultDesc: String(cb.ResultDesc ?? '') },
    });
    return void res.json(accepted);
  }
  const items: { Name: string; Value?: unknown }[] = cb.CallbackMetadata?.Item ?? [];
  const get = (name: string) => items.find((i) => i.Name === name)?.Value;
  const code = String(get('MpesaReceiptNumber') ?? '');
  const amount = Number(get('Amount'));
  if (!code || amount !== Number(request.amount)) throw new HttpError(400, 'Rejected');
  const member = request.memberId ? await prisma.member.findUnique({ where: { id: request.memberId } }) : null;
  const result = await record({
    code, amount, source: 'STK', shortcode: config.stkShortcode, paidAt: fromStamp(get('TransactionDate')),
    accountRef: request.accountRef, msisdn: request.phone, payerName: member?.fullName, raw: req.body,
    cellId: request.cellId ?? undefined, fund: request.fund ?? undefined, harambeeId: request.harambeeId, memberId: request.memberId,
  });
  // The paybill confirmation may have arrived first, without the member or harambee.
  if (result.duplicate && request.fund) {
    const tx = await prisma.mpesaTransaction.findUnique({ where: { transactionCode: code } });
    if (tx && member) await prisma.churchGift.updateMany({ where: { transactionId: tx.id }, data: { memberId: member.id, contributorName: member.fullName } });
  }
  if (result.duplicate && request.cellId) {
    await prisma.cellContribution.updateMany({
      where: { cellId: request.cellId, transaction: { transactionCode: code } },
      data: {
        harambeeId: request.harambeeId, memberId: request.memberId,
        ...(member ? { contributorName: member.fullName } : {}),
      },
    });
  }
  await prisma.stkRequest.update({
    where: { id: request.id },
    data: { status: 'SUCCESS', resultCode: 0, resultDesc: String(cb.ResultDesc ?? ''), transactionCode: code },
  });
  res.json(accepted);
});

// ----- Signed-in members -----
const ready: RequestHandler = (_req, res, next) => {
  if (res.locals.user.mustChangePassword) throw new HttpError(403, 'Change your password first');
  next();
};
const signedIn = [authenticate, ready];
const kenyan = (p: string) => p.replace(/\D/g, '').replace(/^0/, '254').replace(/^(?=[17]\d{8}$)/, '254');

async function myCells(user: any) {
  const office: string[] = user.roles
    .filter((r: any) => r.cellId && r.role.startsWith('CELL_')).map((r: any) => r.cellId);
  const joined = user.memberId
    ? await prisma.cellMembership.findMany({ where: { memberId: user.memberId, leftAt: null } }) : [];
  return prisma.prayerCell.findMany({
    where: { id: { in: [...office, ...joined.map((m) => m.cellId)] }, status: 'ACTIVE' },
    include: {
      aliases: { where: { isPrimary: true } },
      harambees: { where: { status: 'OPEN' }, select: { id: true, title: true } },
    },
  });
}

const paybill = async () => (await prisma.setting.findUnique({ where: { key: 'PAYBILL' } }))?.value ?? (process.env.ECO_CHURCH_PAYBILL?.trim() || '856121');

payRoutes.post('/church-accounts', ...signedIn, async (req, res) => {
  const user = res.locals.user;
  if (!user.roles.some((r: any) => r.role === 'TREASURER')) throw new HttpError(403, 'Not allowed');
  const list = Array.isArray(req.body?.accounts) ? req.body.accounts.slice(0, 12) : [];
  const clean = list
    .map((a: any) => ({ label: String(a?.label ?? '').trim().slice(0, 40), account: String(a?.account ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 20) }))
    .filter((a: any) => a.label && a.account);
  if (!clean.length) throw new HttpError(400, 'Add at least one account with a name and an account number');
  const value = JSON.stringify(clean);
  await prisma.setting.upsert({ where: { key: 'CHURCH_ACCOUNTS' }, create: { key: 'CHURCH_ACCOUNTS', value, updatedById: user.id }, update: { value, updatedById: user.id } });
  await audit(user.id, 'CHURCH_ACCOUNTS_CHANGE', 'Setting', 'CHURCH_ACCOUNTS', { accounts: clean });
  res.json({ accounts: clean });
});
payRoutes.get('/paybill', ...signedIn, async (_req, res) => { res.json({ paybill: await paybill() }); });
payRoutes.post('/paybill', ...signedIn, async (req, res) => {
  const user = res.locals.user;
  if (!user.roles.some((r: any) => r.role === 'TREASURER')) throw new HttpError(403, 'Not allowed');
  const value = String(req.body?.paybill ?? '').trim();
  if (!/^\d{5,7}$/.test(value)) throw new HttpError(400, 'A paybill number has 5 to 7 digits');
  const before = await paybill();
  await prisma.setting.upsert({ where: { key: 'PAYBILL' }, create: { key: 'PAYBILL', value, updatedById: user.id }, update: { value, updatedById: user.id } });
  await audit(user.id, 'PAYBILL_CHANGE', 'Setting', 'PAYBILL', { from: before, to: value });
  res.json({ paybill: value });
});

payRoutes.get('/options', ...signedIn, async (_req, res) => {
  const cells = await myCells(res.locals.user);
  res.json({
    enabled: stkReady(), paybill: await paybill(), churchAccounts: await churchFunds(), name: res.locals.user.fullName,
    phone: res.locals.user.phone,
    cells: cells.map((c) => ({ id: c.id, name: c.name, harambees: c.harambees, account: c.aliases[0]?.alias })),
  });
});

const limit = rateLimit({
  windowMs: 10 * 60_000, limit: 5,
  keyGenerator: (_req, res) => String(res.locals.user.id),
  message: { error: 'Too many payment requests. Wait a few minutes.' },
});

const officerLimit = rateLimit({
  windowMs: 10 * 60_000, limit: 60,
  keyGenerator: (_req, res) => `o:${res.locals.user.id}`,
  message: { error: 'Too many payment requests. Wait a few minutes.' },
});
const pickLimit: RequestHandler = (req, res, next) => {
  const onBehalf = String(req.body?.memberId ?? '');
  return (onBehalf && onBehalf !== res.locals.user.memberId ? officerLimit : limit)(req, res, next);
};
payRoutes.post('/stk', ...signedIn, pickLimit, async (req, res) => {
  if (!stkReady()) throw new HttpError(503, 'M-Pesa prompts are not set up yet');
  const user = res.locals.user;
  const phone = kenyan(String(req.body?.phone ?? ''));
  const amount = Number(req.body?.amount);
  if (!/^254[17]\d{8}$/.test(phone)) throw new HttpError(400, 'Enter a valid Safaricom number');
  if (!Number.isInteger(amount) || amount < 1 || amount > 250_000) throw new HttpError(400, 'Enter a whole amount in shillings');
  if (req.body?.target === 'church') {
    const fund = (await churchFunds()).find((a) => a.account === req.body?.fund);
    if (!fund) throw new HttpError(400, 'Choose what you are giving to');
    if (await prisma.stkRequest.findFirst({ where: { phone, status: 'PENDING', createdAt: { gt: new Date(Date.now() - 60_000) } } }))
      throw new HttpError(409, 'A prompt was just sent to that phone. Wait a minute.');
    const stamp = eatStamp();
    const sent = await daraja('/mpesa/stkpush/v1/processrequest', {
      BusinessShortCode: config.stkShortcode, Password: Buffer.from(config.stkShortcode + config.passkey + stamp).toString('base64'),
      Timestamp: stamp, TransactionType: 'CustomerPayBillOnline', Amount: amount, PartyA: phone, PartyB: config.stkShortcode,
      PhoneNumber: phone, CallBackURL: callbackUrl('stk'), AccountReference: fund.account.slice(0, 12), TransactionDesc: 'Church gift',
    });
    if (sent.ResponseCode !== '0') throw new HttpError(502, 'M-Pesa did not send the prompt');
    const made = await prisma.stkRequest.create({
      data: {
        checkoutRequestId: sent.CheckoutRequestID, merchantRequestId: sent.MerchantRequestID, phone, amount,
        accountRef: fund.account, fund: fund.account, memberId: user.memberId ?? null,
      },
    });
    await audit(user.id, 'STK_REQUEST', 'StkRequest', made.id);
    return void res.status(201).json({ id: made.id });
  }
  const cell = (await myCells(user)).find((c) => c.id === req.body?.cellId);
  const alias = cell?.aliases[0]?.alias;
  if (!cell || !alias) throw new HttpError(400, 'Choose your prayer cell');
  // A cell leader or secretary may send the prompt for another member of the same cell.
  let targetMemberId: string | null = user.memberId ?? null;
  const onBehalf = String(req.body?.memberId ?? '');
  if (onBehalf && onBehalf !== user.memberId) {
    if (!user.roles.some((r: any) => r.cellId === cell.id && r.role.startsWith('CELL_'))) throw new HttpError(403, 'Only a cell officer can send a prompt for another member');
    const inCell = await prisma.cellMembership.findFirst({ where: { memberId: onBehalf, cellId: cell.id, leftAt: null } });
    if (!inCell) throw new HttpError(400, 'Choose a member of this cell');
    targetMemberId = onBehalf;
  }
  const harambeeId = String(req.body?.harambeeId ?? '') || null;
  if (harambeeId && !cell.harambees.some((h) => h.id === harambeeId)) throw new HttpError(400, 'Choose an open harambee');
  const waiting = await prisma.stkRequest.findFirst({
    where: { phone, status: 'PENDING', createdAt: { gt: new Date(Date.now() - 60_000) } },
  });
  if (waiting) throw new HttpError(409, 'A prompt was just sent to that phone. Wait a minute.');

  const timestamp = eatStamp();
  const data = await daraja('/mpesa/stkpush/v1/processrequest', {
    BusinessShortCode: config.stkShortcode,
    Password: Buffer.from(config.stkShortcode + config.passkey + timestamp).toString('base64'),
    Timestamp: timestamp,
    TransactionType: 'CustomerPayBillOnline',
    Amount: amount,
    PartyA: phone,
    PartyB: config.stkShortcode,
    PhoneNumber: phone,
    CallBackURL: callbackUrl('stk'),
    AccountReference: alias,
    TransactionDesc: 'Cell gift',
  });
  if (data.ResponseCode !== '0') throw new HttpError(502, 'M-Pesa did not send the prompt');
  const request = await prisma.stkRequest.create({
    data: {
      checkoutRequestId: data.CheckoutRequestID, merchantRequestId: data.MerchantRequestID,
      phone, amount, accountRef: alias, cellId: cell.id, harambeeId, memberId: targetMemberId,
    },
  });
  await audit(user.id, 'STK_REQUEST', 'StkRequest', request.id);
  res.status(201).json({ id: request.id });
});

payRoutes.get('/stk/:id', ...signedIn, async (req, res) => {
  const id = String(req.params.id);
  // Only the person who asked for the prompt can read its status.
  const mine = await prisma.auditLog.findFirst({ where: { userId: res.locals.user.id, entity: 'StkRequest', entityId: id } });
  let request = mine ? await prisma.stkRequest.findUnique({ where: { id } }) : null;
  if (!request) throw new HttpError(404, 'Request not found');
  if (request.status === 'PENDING' && Date.now() - +request.createdAt > 30_000) {
    const timestamp = eatStamp();
    const q = await daraja('/mpesa/stkpushquery/v1/query', {
      BusinessShortCode: config.stkShortcode, Timestamp: timestamp, CheckoutRequestID: request.checkoutRequestId,
      Password: Buffer.from(config.stkShortcode + config.passkey + timestamp).toString('base64'),
    }).catch(() => null);
    // Only a definite failure is recorded. Success always comes from the callback, which carries the receipt.
    if (q?.ResultCode !== undefined && !['0', '4999'].includes(String(q.ResultCode))) {
      await prisma.stkRequest.updateMany({
        where: { id, status: 'PENDING' }, data: { status: 'FAILED', resultCode: Number(q.ResultCode), resultDesc: String(q.ResultDesc ?? '') },
      });
      request = await prisma.stkRequest.findUniqueOrThrow({ where: { id } });
    }
  }
  res.json({ status: request.status, message: request.resultDesc });
});

