import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { authenticate, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';
import { extras, boardLimit } from './treasury.extras';
import { boardApproval } from '../board/budget.link';
import { boardApprovedIds } from '../board/approved';

export const treasuryRoutes = Router();
treasuryRoutes.use(authenticate, requireRole('DEPARTMENT_LEADER', 'TREASURER', 'CHURCH_ADMIN', 'CHURCH_CLERK'));
treasuryRoutes.use(extras);

const has = (u: any, role: string) => u.roles.some((r: any) => r.role === role);
const leads = (u: any, id: string) => u.roles.some((r: any) => r.role === 'DEPARTMENT_LEADER' && r.departmentId === id);
const text = (v: unknown) => String(v ?? '').trim().slice(0, 500);
const money = (v: unknown) => {
  const n = Number(v);
  if (!(n >= 1 && n < 1e9)) throw new HttpError(400, 'Enter a valid amount');
  return Math.round(n * 100) / 100;
};
const EDITABLE = ['DRAFT', 'AMENDMENT_REQUESTED'];
const OPEN = ['SUBMITTED', 'UNDER_REVIEW'];
const FLOW: Record<string, [string[], string, string]> = {
  submit: [EDITABLE, 'SUBMITTED', 'LEADER'],
  cancel: [[...EDITABLE, 'SUBMITTED'], 'CANCELLED', 'LEADER'],
  reopen: [['REJECTED', 'CANCELLED'], 'DRAFT', 'LEADER'],
  recommend: [['SUBMITTED'], 'UNDER_REVIEW', 'TREASURER'],
  approve: [['UNDER_REVIEW'], 'APPROVED', 'CHURCH_ADMIN'],
  amend: [OPEN, 'AMENDMENT_REQUESTED', 'REVIEWER'],
  reject: [OPEN, 'REJECTED', 'REVIEWER'],
  release: [['APPROVED'], 'CANCELLED', 'REVIEWER'],
};
// one writer at a time per budget line or payment reference, until the transaction ends
const lock = (db: any, key: string) => db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;

async function available(db: any, itemId: string) {
  const item = await db.budgetItem.findUniqueOrThrow({ where: { id: itemId }, include: { budget: true } });
  const used = await db.financialRequest.aggregate({ where: { budgetItemId: itemId, status: { in: ['APPROVED', 'DISBURSED'] } }, _sum: { amount: true } });
  return { item, left: Math.round((Number(item.approvedAmount ?? 0) - Number(used._sum.amount ?? 0)) * 100) / 100 };
}

treasuryRoutes.get('/', async (_req, res) => {
  const u = res.locals.user;
  const all = has(u, 'TREASURER') || has(u, 'CHURCH_ADMIN') || has(u, 'CHURCH_CLERK');
  const mine = u.roles.map((r: any) => r.departmentId).filter(Boolean);
  const departments = await prisma.department.findMany({ where: all ? {} : { id: { in: mine } }, orderBy: { name: 'asc' } });
  const budgets = await prisma.budget.findMany({
    where: { departmentId: { in: departments.map((d) => d.id) } },
    include: { department: true, financialYear: true, items: { include: { requests: { include: { disbursement: true }, orderBy: { createdAt: 'asc' } } } } },
    orderBy: [{ financialYear: { year: 'desc' } }, { createdAt: 'desc' }],
  });
  const ids = budgets.flatMap((b) => [b.id, ...b.items.flatMap((i) => i.requests.map((r) => r.id))]);
  const history = await prisma.approvalAction.findMany({ where: { entityId: { in: ids } }, orderBy: { createdAt: 'asc' } });
  const people = await prisma.user.findMany({ where: { id: { in: history.map((h) => h.actorId) } }, select: { id: true, fullName: true } });
  // The Church Board's approval of a budget stands until the budget is cancelled or rejected, or the Board asks for changes.
  const boardOk = (id: string) => history.filter((h) => h.entityId === id && ['board_approve', 'cancel', 'reject', 'board_reject', 'board_amend'].includes(h.action)).pop()?.action === 'board_approve';
  const passed = await boardApprovedIds();
  res.json({
    departments: departments.map((d) => ({ id: d.id, name: d.name, mine: leads(u, d.id) })),
    budgets: budgets.filter((b) => !has(u, 'TREASURER') || has(u, 'CHURCH_ADMIN') || has(u, 'CHURCH_CLERK') || leads(u, b.departmentId) || passed.includes(b.id)).map((b) => ({ ...b, mine: leads(u, b.departmentId), boardApproved: boardOk(b.id) })),
    history: history.map((h) => ({ ...h, by: people.find((p) => p.id === h.actorId)?.fullName ?? 'Unknown' })),
    treasurer: has(u, 'TREASURER'), approver: has(u, 'CHURCH_ADMIN'), clerk: has(u, 'CHURCH_CLERK'), boardLimit: await boardLimit(),
  });
});

treasuryRoutes.post('/budgets', async (req, res) => {
  const departmentId = String(req.body?.departmentId ?? ''), year = Number(req.body?.year);
  if (!leads(res.locals.user, departmentId)) throw new HttpError(403, 'Not allowed');
  if (!Number.isInteger(year) || year < 2020 || year > 2100) throw new HttpError(400, 'Enter a year');
  const fy = await prisma.financialYear.upsert({ where: { year }, update: {}, create: { year, startsOn: new Date(Date.UTC(year, 0, 1)), endsOn: new Date(Date.UTC(year, 11, 31)) } });
  if (fy.isClosed) throw new HttpError(409, 'That year is closed');
  if (await prisma.budget.findFirst({ where: { departmentId, financialYearId: fy.id } })) throw new HttpError(409, 'That department already has a budget for this year');
  const b = await prisma.budget.create({ data: { departmentId, financialYearId: fy.id } });
  await audit(res.locals.user.id, 'BUDGET_CREATE', 'Budget', b.id);
  res.json(b);
});

async function editable(u: any, budgetId: string) {
  const b = await prisma.budget.findUniqueOrThrow({ where: { id: budgetId } });
  if (!leads(u, b.departmentId)) throw new HttpError(403, 'Not allowed');
  if (!EDITABLE.includes(b.status)) throw new HttpError(409, 'This budget can no longer be edited');
  return b;
}
treasuryRoutes.post('/budgets/:id/items', async (req, res) => {
  const b = await editable(res.locals.user, String(req.params.id));
  const category = text(req.body?.category), description = text(req.body?.description);
  if (!category || !description) throw new HttpError(400, 'Category and description are required');
  await prisma.budgetItem.create({ data: { budgetId: b.id, category, description, requestedAmount: money(req.body?.amount) } });
  await audit(res.locals.user.id, 'BUDGET_ITEM_ADD', 'Budget', b.id);
  res.json({ ok: true });
});
treasuryRoutes.post('/items/:id/remove', async (req, res) => {
  const item = await prisma.budgetItem.findUniqueOrThrow({ where: { id: String(req.params.id) } });
  await editable(res.locals.user, item.budgetId);
  await prisma.budgetItem.delete({ where: { id: item.id } });
  await audit(res.locals.user.id, 'BUDGET_ITEM_REMOVE', 'Budget', item.budgetId, { description: item.description });
  res.json({ ok: true });
});

treasuryRoutes.post('/requests', async (req, res) => {
  const purpose = text(req.body?.purpose), amount = money(req.body?.amount);
  const { item, left } = await available(prisma, String(req.body?.budgetItemId));
  if (!leads(res.locals.user, item.budget.departmentId)) throw new HttpError(403, 'Not allowed');
  if (item.budget.status !== 'APPROVED' || !purpose) throw new HttpError(400, 'Choose an approved budget line and state the purpose');
  if (amount > left) throw new HttpError(409, `Only KES ${left} is available on that line`);
  const seq = await prisma.sequence.upsert({ where: { key: 'REQUEST' }, create: { key: 'REQUEST', value: 1 }, update: { value: { increment: 1 } } });
  const r = await prisma.financialRequest.create({ data: { reference: `REQ-${String(seq.value).padStart(4, '0')}`, budgetItemId: item.id, purpose, amount, requestedById: res.locals.user.id } });
  await audit(res.locals.user.id, 'REQUEST_CREATE', 'FinancialRequest', r.id);
  res.json(r);
});

treasuryRoutes.post('/:kind/:id/:action', async (req, res, next) => {
  const { kind, id, action } = req.params as Record<string, string>;
  if (!Object.hasOwn(FLOW, action) || (kind !== 'budget' && kind !== 'request') || (kind === 'budget' && action === 'release')) return next();
  const [from, to, role] = FLOW[action];
  const u = res.locals.user, comment = text(req.body?.comment);
  if (['amend', 'reject', 'cancel', 'release'].includes(action) && !comment) throw new HttpError(400, 'A reason is required');
  await prisma.$transaction(async (db) => {
    await lock(db, id);
    const model: any = kind === 'budget' ? db.budget : db.financialRequest;
    const row: any = await model.findUniqueOrThrow({ where: { id }, include: kind === 'budget' ? { items: true } : { budgetItem: { include: { budget: true } } } });
    const departmentId = kind === 'budget' ? row.departmentId : row.budgetItem.budget.departmentId;
    const value = kind === 'budget' ? row.items.reduce((t: number, i: any) => t + Number(i.requestedAmount), 0) : Number(row.amount);
    const limit = await boardLimit();
    const board = limit !== null && value > limit;
    const boardNote = kind === 'budget' ? await boardApproval(db, id) : null;
    const allowed = role === 'LEADER' ? leads(u, departmentId)
      : role === 'REVIEWER' ? has(u, 'TREASURER') || has(u, 'CHURCH_ADMIN') || (board && has(u, 'CHURCH_CLERK'))
      : action === 'approve' && boardNote ? has(u, 'CHURCH_ADMIN') || has(u, 'CHURCH_CLERK')
      : has(u, action === 'approve' && board ? 'CHURCH_CLERK' : role);
    if (!allowed) throw new HttpError(403, 'Not allowed');
    if (!from.includes(row.status)) throw new HttpError(409, 'That step is not available now');
    if (action === 'recommend' && kind === 'budget' && !boardNote) throw new HttpError(409, 'The Church Board must approve this budget first');
    if (action === 'recommend' || action === 'approve') {
      const earlier = await db.approvalAction.findFirst({ where: { entityId: id, actorId: u.id, action: { in: ['submit', 'recommend'] } } });
      if (earlier || row.requestedById === u.id) throw new HttpError(403, 'A different officer must do this step');
    }
    if (action === 'submit' && kind === 'budget' && !row.items.length) throw new HttpError(400, 'Add at least one budget line');
    if (kind === 'request' && (action === 'submit' || action === 'approve')) {
      await lock(db, row.budgetItemId);
      const { left } = await available(db, row.budgetItemId);
      if (Number(action === 'approve' ? req.body?.amount || row.amount : row.amount) > left) throw new HttpError(409, `Only KES ${left} is left on that budget line`);
    }
    let note = comment;
    if (action === 'approve' && boardNote) note = boardNote;
    else if (action === 'approve' && board) {
      const ref = text(req.body?.resolution).toUpperCase();
      if (!(await db.resolution.findFirst({ where: { reference: ref, meeting: { committee: { type: 'CHURCH_BOARD' } } } })))
        throw new HttpError(400, 'Quote a Church Board resolution reference');
      note = `Board ${ref}`;
    }
    const agreed = (v: unknown, max: number) => {
      if (v === undefined || v === '') return max;
      const n = Number(v);
      if (!(n >= 0 && n <= max)) throw new HttpError(400, 'The approved amount cannot exceed the amount requested');
      return Math.round(n * 100) / 100;
    };
    const change: any = { status: to };
    if (kind === 'request' && action === 'approve') {
      change.amount = agreed(req.body?.amount, Number(row.amount));
      if (!change.amount) throw new HttpError(400, 'Reject the request instead of approving zero');
      if (change.amount < Number(row.amount)) note = `${note} (requested KES ${row.amount}, approved KES ${change.amount})`.trim();
    }
    await model.update({ where: { id }, data: change });
    if (kind === 'budget' && action === 'approve')
      for (const i of row.items) await db.budgetItem.update({ where: { id: i.id }, data: { approvedAmount: agreed(req.body?.amounts?.[i.id], Number(i.requestedAmount)) } });
    await db.approvalAction.create({ data: { entity: kind, entityId: id, action, fromStatus: row.status, toStatus: to, comment: note || null, actorId: u.id } });
    await audit(u.id, `${kind}_${action}`.toUpperCase(), kind, id, undefined, db);
  });
  res.json({ ok: true });
});

treasuryRoutes.post('/requests/:id/disburse', requireRole('TREASURER'), async (req, res) => {
  const id = String(req.params.id), u = res.locals.user;
  const method = req.body?.method, paymentRef = text(req.body?.paymentRef).toUpperCase();
  if (!['MPESA', 'CASH', 'BANK'].includes(method) || !paymentRef) throw new HttpError(400, 'Method and payment reference are required');
  await prisma.$transaction(async (db) => {
    await lock(db, id);
    await lock(db, `pay:${paymentRef}`);
    const r = await db.financialRequest.findUniqueOrThrow({ where: { id } });
    if (r.status !== 'APPROVED') throw new HttpError(409, 'Only approved requests can be paid');
    const approved = await db.approvalAction.findFirst({ where: { entityId: id, actorId: u.id, action: 'approve' } });
    if (r.requestedById === u.id || approved) throw new HttpError(403, 'A different officer must pay this');
    if (await db.disbursement.findFirst({ where: { paymentRef: { equals: paymentRef, mode: 'insensitive' } } }))
      throw new HttpError(409, 'That payment reference is already recorded');
    await db.financialRequest.update({ where: { id }, data: { status: 'DISBURSED' } });
    await db.disbursement.create({ data: { requestId: id, amount: r.amount, method, paymentRef, paidAt: new Date(), recordedById: u.id } });
    await db.approvalAction.create({ data: { entity: 'request', entityId: id, action: 'disburse', fromStatus: 'APPROVED', toStatus: 'DISBURSED', comment: `${method} ${paymentRef}`, actorId: u.id } });
    await audit(u.id, 'REQUEST_DISBURSE', 'FinancialRequest', id, { paymentRef }, db);
  });
  res.json({ ok: true });
});