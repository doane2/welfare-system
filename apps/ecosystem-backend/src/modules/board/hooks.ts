import type { RequestHandler } from 'express';
import { db, live, tellUsers, usersWithRole, boardCommittee } from './board.lib';
import { boardApproval } from './budget.link';

let last = 0;
let running = false;
const OPEN_ITEM = ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'SCHEDULED'];

/** A submitted department budget becomes a Board agenda item for the Church Clerk, unless one is already open or the Board has already approved it. */
export async function syncBudgetAgendas(force = false) {
  if (running || (!force && Date.now() - last < 8000)) return;
  running = true; last = Date.now();
  try {
    const budgets: any[] = await db.budget.findMany({
      where: { status: { in: ['SUBMITTED', 'UNDER_REVIEW'] } },
      include: { department: true, financialYear: true, items: true },
    });
    if (!budgets.length) return;
    const open: any[] = await db.agendaItem.findMany({
      where: { kind: 'BUDGET', refId: { in: budgets.map((b) => b.id) }, status: { in: OPEN_ITEM } }, select: { refId: true },
    });
    const busy = new Set<string>(open.map((o) => o.refId));
    const board = await boardCommittee();
    const clerks = await usersWithRole('CHURCH_CLERK');
    for (const b of budgets) {
      if (busy.has(b.id) || (await boardApproval(db, b.id))) continue;
      const lead = await db.roleAssignment.findFirst({ where: { role: 'DEPARTMENT_LEADER', departmentId: b.departmentId, ...live() } });
      const by: string | undefined = lead?.userId ?? clerks[0];
      if (!by) continue;
      const total = b.items.reduce((t: number, i: any) => t + Number(i.requestedAmount), 0);
      const top = [...b.items].sort((x: any, y: any) => Number(y.requestedAmount) - Number(x.requestedAmount)).slice(0, 5)
        .map((i: any) => `${i.category}: KES ${Math.round(Number(i.requestedAmount)).toLocaleString()}`).join('\n');
      const item = await db.agendaItem.create({
        data: {
          committeeId: board.id, departmentId: b.departmentId, title: `Budget ${b.financialYear.year}: ${b.department.name}`,
          background: `Requested total KES ${Math.round(total).toLocaleString()} across ${b.items.length} line(s).\n${top}`,
          departmentDecision: 'Budget prepared by the department and sent to the Church Treasurer', status: 'SUBMITTED',
          submittedById: by, kind: 'BUDGET', refId: b.id,
        },
      });
      await db.approvalAction.create({ data: { entity: 'AgendaItem', entityId: item.id, action: 'submit', fromStatus: 'DRAFT', toStatus: 'SUBMITTED', comment: 'Sent automatically with the budget', actorId: by } });
      await tellUsers(clerks, 'Budget awaiting Board approval', `Crater SDA: the ${b.department.name} budget for ${b.financialYear.year} is on the agenda pipeline for Board approval.`, { email: false });
    }
  } finally { running = false; }
}

export const budgetSyncMiddleware: RequestHandler = (_req, _res, next) => { syncBudgetAgendas().catch((e) => console.error('[budget sync]', e?.message)).finally(() => next()); };

const SAYS: Record<string, string> = {
  review: 'has been received by the Church Clerk',
  schedule: 'has been forwarded to the Church Board for discussion',
  approve: 'has been approved by the Church Clerk for the Church Board',
  amend: 'needs amendments before it can go to the Board',
  reject: 'was not taken forward',
  defer: 'has been deferred to a later Board meeting',
};

/** Keeps the budget in step with what the Board does to its agenda item. Board approval is recorded, and the Treasurer takes over from there. */
async function budgetOutcome(item: any, action: string, outcome: string, body: any, actorId?: string) {
  const b = await db.budget.findUnique({ where: { id: item.refId }, include: { department: true, financialYear: true } });
  if (!b || !['SUBMITTED', 'UNDER_REVIEW'].includes(b.status)) return;
  const actor: string = actorId ?? item.submittedById;
  const log = (act: string, to: string, comment: string) =>
    db.approvalAction.create({ data: { entity: 'budget', entityId: b.id, action: act, fromStatus: b.status, toStatus: to, comment: comment.slice(0, 300), actorId: actor } });
  if (action === 'decide' && outcome === 'APPROVED') {
    await log('board_approve', b.status, `Approved by the Church Board${item.boardDecision ? `: ${item.boardDecision}` : ''}`);
    await tellUsers(await usersWithRole('TREASURER'), 'Budget approved by the Board',
      `Crater SDA: the Church Board approved "${item.title}". Please review it, then recommend it or ask the department to amend it.`);
  } else if ((action === 'decide' && outcome === 'REJECTED') || action === 'reject') {
    await db.budget.update({ where: { id: b.id }, data: { status: 'REJECTED' } });
    await log('board_reject', 'REJECTED', String(body.comment || item.boardDecision || 'Not approved by the Church Board'));
  } else if (action === 'amend') {
    await db.budget.update({ where: { id: b.id }, data: { status: 'AMENDMENT_REQUESTED' } });
    await log('board_amend', 'AMENDMENT_REQUESTED', String(body.comment || 'The Church Board asked for changes'));
    await db.agendaItem.update({ where: { id: item.id }, data: { status: 'WITHDRAWN' } });
  }
}

async function afterAgenda(id: string, action: string, body: any, actorId?: string) {
  const item = await db.agendaItem.findUnique({ where: { id } });
  if (!item) return;
  if (action === 'submit') {
    await tellUsers(await usersWithRole('CHURCH_CLERK'), 'New agenda item', `Crater SDA: a new agenda item "${item.title}" is waiting for the Church Clerk.`, { email: false });
    return;
  }
  let says = SAYS[action];
  let outcome = '';
  if (action === 'decide') {
    const given = String(body.outcome ?? '').toUpperCase();
    outcome = ['APPROVED', 'REJECTED', 'DEFERRED'].includes(given) ? given
      : /reject|declin|denied|not approved|disapprov/i.test(item.boardDecision ?? '') ? 'REJECTED' : 'APPROVED';
    says = outcome === 'DEFERRED' ? SAYS.defer : outcome === 'REJECTED' ? 'was not approved by the Church Board' : 'was approved by the Church Board';
  }
  if (!says) return;
  const leaders: any[] = item.departmentId ? await db.roleAssignment.findMany({ where: { role: 'DEPARTMENT_LEADER', departmentId: item.departmentId, ...live() }, select: { userId: true } }) : [];
  const others = leaders.map((l) => l.userId as string).filter((u) => u !== item.submittedById && u !== actorId);
  let msg = `Crater SDA: your agenda item "${item.title}" ${says}.`;
  if (action === 'decide') msg += `${item.boardDecision ? ` Decision: ${item.boardDecision}.` : ''}${String(body.resolution ?? '').trim() ? ' A resolution has been recorded.' : ''}`;
  if (item.submittedById !== actorId) await tellUsers([item.submittedById], 'Agenda update', msg, { email: false });
  if (others.length) await tellUsers(others, 'Agenda update', msg);

  if (action === 'decide' && outcome === 'DEFERRED') {
    await db.agendaItem.update({ where: { id }, data: { status: 'SCHEDULED', meetingId: null } });
    await db.approvalAction.create({ data: { entity: 'AgendaItem', entityId: id, action: 'defer', fromStatus: 'DECIDED', toStatus: 'SCHEDULED', comment: 'Deferred by the Board', actorId: actorId ?? item.submittedById } });
  }
  if (item.kind === 'BUDGET' && item.refId) await budgetOutcome(item, action, outcome, body, actorId);
}

export const agendaHook: RequestHandler = (req, res, next) => {
  if (req.method !== 'POST') return next();
  const id = String(req.params.id), action = String(req.params.action), body = { ...(req.body ?? {}) };
  res.on('finish', () => {
    if (res.statusCode === 200) afterAgenda(id, action, body, res.locals.user?.id).catch((e) => console.error('[agenda hook]', e?.message));
  });
  next();
};

export const resolutionHook: RequestHandler = (req, res, next) => {
  if (req.method !== 'POST') return next();
  const id = String(req.params.id);
  res.on('finish', () => {
    if (res.statusCode !== 200) return;
    (async () => {
      const r = await db.resolution.findUnique({ where: { id } });
      if (!r?.assignee) return;
      const dept = await db.department.findFirst({ where: { name: r.assignee } });
      if (!dept) return;
      const leaders: any[] = await db.roleAssignment.findMany({ where: { role: 'DEPARTMENT_LEADER', departmentId: dept.id, ...live() }, select: { userId: true } });
      await tellUsers(leaders.map((l) => l.userId as string), 'Resolution update', `Crater SDA: resolution ${r.reference} is now ${String(r.status).toLowerCase().replace(/_/g, ' ')}.`);
    })().catch((e) => console.error('[resolution hook]', e?.message));
  });
  next();
};