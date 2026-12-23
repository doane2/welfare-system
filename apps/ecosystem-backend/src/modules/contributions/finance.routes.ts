import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { authenticate, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';
import { sendReceipt } from '../../services/receiptNotice';

export const financeRoutes = Router();
financeRoutes.use(authenticate, requireRole('CELL_LEADER', 'CELL_SECRETARY'));

// Every route is limited to a cell where the signed-in person holds office.
financeRoutes.param('cellId', (_req, res, next, cellId) => {
  const mine = res.locals.user.roles.some(
    (r: { role: string; cellId: string | null }) => r.cellId === cellId && r.role.startsWith('CELL_'));
  if (!mine) return next(new HttpError(403, 'Not your cell'));
  if (_req.method === 'GET') return next();
  prisma.prayerCell.findUnique({ where: { id: String(cellId) } })
    .then((c) => next(c?.status === 'ACTIVE' ? undefined : new HttpError(409, 'This cell is not active')), next);
});

const money = (v: unknown) => {
  const n = Number(v);
  if (!/^\d+(\.\d{1,2})?$/.test(String(v)) || n <= 0 || n > 10_000_000) throw new HttpError(400, 'Enter a valid amount');
  return n;
};
const openHarambee = async (id: string, cellId: string) => {
  if (!(await prisma.harambee.findFirst({ where: { id, cellId, status: 'OPEN' } })))
    throw new HttpError(400, 'Choose an open harambee');
};
const cellMember = async (memberId: string, cellId: string) => {
  const found = await prisma.cellMembership.findFirst({ where: { memberId, cellId, leftAt: null }, include: { member: true } });
  if (!found) throw new HttpError(400, 'Choose a member of this cell');
  return found.member;
};

financeRoutes.get('/:cellId', async (req, res) => {
  const cellId = String(req.params.cellId);
  const harambees = await prisma.harambee.findMany({
    where: { cellId },
    include: {
      contributions: { where: { status: 'POSTED' }, select: { amount: true } },
      pledges: { where: { cancelledAt: null }, select: { amount: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
  const contributions = await prisma.cellContribution.findMany({ where: { cellId }, orderBy: { createdAt: 'desc' }, take: 100 });
  const sum = (rows: { amount: unknown }[]) => rows.reduce((t, r) => t + Math.round(Number(r.amount) * 100), 0) / 100;
  res.json({
    contributions,
    harambees: harambees.map((h) => ({
      id: h.id, title: h.title, status: h.status, target: Number(h.targetAmount),
      raised: sum(h.contributions), pledged: sum(h.pledges),
    })),
  });
});

financeRoutes.post('/:cellId/harambees', async (req, res) => {
  const title = String(req.body?.title ?? '').trim();
  if (!title) throw new HttpError(400, 'Title required');
  const h = await prisma.harambee.create({
    data: {
      cellId: String(req.params.cellId), title, targetAmount: money(req.body.targetAmount),
      startsOn: new Date(), status: 'OPEN', createdById: res.locals.user.id,
      purpose: String(req.body.purpose ?? '').trim() || null,
      endsOn: Date.parse(req.body.endsOn) ? new Date(req.body.endsOn) : null,
    },
  });
  await audit(res.locals.user.id, 'HARAMBEE_CREATE', 'Harambee', h.id);
  res.status(201).json(h);
});

financeRoutes.post('/:cellId/harambees/:id/close', async (req, res) => {
  const { cellId, id } = req.params as Record<string, string>;
  const { count } = await prisma.harambee.updateMany({ where: { id, cellId, status: 'OPEN' }, data: { status: 'CLOSED' } });
  if (!count) throw new HttpError(409, 'That harambee is not open');
  await audit(res.locals.user.id, 'HARAMBEE_CLOSE', 'Harambee', id);
  res.json({ ok: true });
});

financeRoutes.post('/:cellId/pledges', async (req, res) => {
  const cellId = String(req.params.cellId);
  const { harambeeId, memberId, amount } = req.body ?? {};
  await openHarambee(String(harambeeId), cellId);
  const member = await cellMember(String(memberId), cellId);
  const pledge = await prisma.pledge.create({
    data: { harambeeId, memberId, pledgerName: member.fullName, amount: money(amount) },
  });
  await audit(res.locals.user.id, 'PLEDGE_CREATE', 'Pledge', pledge.id);
  res.status(201).json(pledge);
});

financeRoutes.post('/:cellId/cash', async (req, res) => {
  const cellId = String(req.params.cellId);
  const b = req.body ?? {};
  if (b.harambeeId) await openHarambee(String(b.harambeeId), cellId);
  const member = b.memberId ? await cellMember(String(b.memberId), cellId) : null;
  const contributorName = member?.fullName ?? String(b.contributorName ?? '').trim();
  if (!contributorName) throw new HttpError(400, 'Choose a member or enter a name');
  const amount = money(b.amount);
  const entry = await prisma.$transaction(async (db) => {
    const seq = await db.sequence.upsert({
      where: { key: 'RECEIPT' }, create: { key: 'RECEIPT', value: 1 }, update: { value: { increment: 1 } },
    });
    const created = await db.cellContribution.create({
      data: {
        receiptNo: `CSDA-R-${String(seq.value).padStart(6, '0')}`, cellId, amount, contributorName,
        harambeeId: b.harambeeId || null, memberId: member?.id ?? null, method: 'CASH',
        status: 'PENDING_CONFIRMATION', paidAt: new Date(), recordedById: res.locals.user.id,
      },
    });
    await audit(res.locals.user.id, 'CASH_RECORD', 'CellContribution', created.id, undefined, db);
    return created;
  });
  res.status(201).json(entry);
});

financeRoutes.post('/:cellId/contributions/:id/:action', async (req, res) => {
  const { cellId, id, action } = req.params as Record<string, string>;
  const by = res.locals.user.id;
  const row = await prisma.cellContribution.findFirst({ where: { id, cellId } });
  if (!row) throw new HttpError(404, 'Entry not found');
  if (action === 'confirm') {
    if (row.status !== 'PENDING_CONFIRMATION') throw new HttpError(409, 'Nothing to confirm');
    if (row.recordedById === by) throw new HttpError(403, 'A second officer must confirm this');
    await prisma.cellContribution.update({ where: { id }, data: { status: 'POSTED', confirmedById: by } });
  } else if (action === 'assign') {
    const harambeeId = String(req.body?.harambeeId ?? '') || null;
    if (row.status === 'VOIDED') throw new HttpError(409, 'That entry is void');
    if (harambeeId) await openHarambee(harambeeId, cellId);
    await prisma.cellContribution.update({ where: { id }, data: { harambeeId, pledgeId: null } });
  } else if (action === 'member') {
    if (row.status === 'VOIDED') throw new HttpError(409, 'That entry is void');
    const member = await cellMember(String(req.body?.memberId), cellId);
    await prisma.cellContribution.update({ where: { id }, data: { memberId: member.id, contributorName: member.fullName } });
  } else if (action === 'void') {
    const reason = String(req.body?.reason ?? '').trim();
    if (!reason || row.status === 'VOIDED') throw new HttpError(400, 'A reason is required, and it must not already be void');
    await prisma.cellContribution.update({
      where: { id }, data: { status: 'VOIDED', voidReason: reason, voidedById: by, voidedAt: new Date() },
    });
  } else throw new HttpError(404, 'Unknown action');
  await audit(by, `CONTRIBUTION_${action.toUpperCase()}`, 'CellContribution', id, { from: row.harambeeId, to: req.body?.harambeeId || null });
  if (action === 'confirm' || action === 'member') sendReceipt(id).catch((e) => console.error(e.message));
  res.json({ ok: true });
});