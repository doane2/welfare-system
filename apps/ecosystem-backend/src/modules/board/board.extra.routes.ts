import { Router, type RequestHandler } from 'express';
import { audit } from '../../lib/audit';
import { HttpError } from '../../middleware/errorHandler';
import { opt, signedIn } from '../../lib/guards';
import { db, has, live } from './board.lib';

/** Declared interests (recusal) on Church Board agenda items. Mounted after the main board routes. */
export const boardExtraRoutes = Router();
boardExtraRoutes.use(...signedIn);

const SEEN = ['UNDER_REVIEW', 'SCHEDULED', 'DECIDED'];

async function boardItem(u: any, id: string) {
  const item = await db.agendaItem.findFirst({ where: { id, committee: { type: 'CHURCH_BOARD' } } });
  const staffer = has(u, 'CHURCH_CLERK', 'CHURCH_ADMIN');
  if (!item || (!staffer && !(has(u, 'BOARD_MEMBER') && SEEN.includes(item.status)))) throw new HttpError(404, 'Agenda item not found');
  return item;
}
async function boardPeople(): Promise<{ id: string; fullName: string }[]> {
  const rows: any[] = await db.roleAssignment.findMany({ where: { role: 'BOARD_MEMBER', ...live() }, include: { user: { select: { id: true, fullName: true } } } });
  return [...new Map<string, any>(rows.map((r) => [r.user.id, r.user])).values()];
}
async function declare(by: any, item: any, userId: string, note: string | null) {
  if (item.status === 'DECIDED') throw new HttpError(409, 'This item has already been decided');
  if (await db.agendaRecusal.findFirst({ where: { agendaItemId: item.id, userId, withdrawnAt: null } })) throw new HttpError(409, 'An interest is already declared for this person');
  await db.agendaRecusal.create({ data: { agendaItemId: item.id, userId, note, declaredById: by.id } });
  await audit(by.id, 'board.recusal.declare', 'AgendaItem', item.id, { userId, onBehalf: by.id !== userId });
}
async function withdraw(by: any, item: any, userId: string) {
  const { count } = await db.agendaRecusal.updateMany({ where: { agendaItemId: item.id, userId, withdrawnAt: null }, data: { withdrawnAt: new Date() } });
  if (!count) throw new HttpError(404, 'No declared interest found');
  await audit(by.id, 'board.recusal.withdraw', 'AgendaItem', item.id, { userId });
}

boardExtraRoutes.get('/agenda/:id/recusals', async (req, res) => {
  const u = res.locals.user, item = await boardItem(u, String(req.params.id));
  const rows: any[] = await db.agendaRecusal.findMany({ where: { agendaItemId: item.id, withdrawnAt: null }, orderBy: { createdAt: 'asc' } });
  const people = await boardPeople();
  const nm = new Map<string, string>(people.map((p) => [p.id, p.fullName]));
  const missing = rows.map((r) => r.userId as string).filter((x) => !nm.has(x));
  if (missing.length) for (const x of (await db.user.findMany({ where: { id: { in: missing } }, select: { id: true, fullName: true } })) as any[]) nm.set(x.id, x.fullName);
  const clerk = has(u, 'CHURCH_CLERK'), open = item.status !== 'DECIDED';
  res.json({
    mine: rows.some((r) => r.userId === u.id),
    people: rows.map((r) => ({ userId: r.userId, name: nm.get(r.userId) ?? 'Unknown', note: r.note })),
    canDeclare: open && has(u, 'BOARD_MEMBER'), canRecord: clerk && open,
    members: clerk && open ? people.filter((p) => !rows.some((r) => r.userId === p.id)).map((p) => ({ id: p.id, name: p.fullName })) : [],
  });
});

boardExtraRoutes.post('/agenda/:id/recuse', async (req, res) => {
  const u = res.locals.user;
  if (!has(u, 'BOARD_MEMBER')) throw new HttpError(403, 'Only Church Board members can declare an interest');
  await declare(u, await boardItem(u, String(req.params.id)), u.id, opt(req.body?.note, 300));
  res.status(201).json({ ok: true });
});
boardExtraRoutes.post('/agenda/:id/recuse/withdraw', async (req, res) => {
  const u = res.locals.user;
  await withdraw(u, await boardItem(u, String(req.params.id)), u.id);
  res.json({ ok: true });
});
/** The Church Clerk records, or removes, a declaration on a member's behalf (for example when it is raised in the meeting). */
boardExtraRoutes.post('/agenda/:id/recuse/record', async (req, res) => {
  const u = res.locals.user;
  if (!has(u, 'CHURCH_CLERK')) throw new HttpError(403, 'Only the Church Clerk can do this');
  const item = await boardItem(u, String(req.params.id));
  const userId = String(req.body?.userId ?? '');
  if (req.body?.withdraw === true) { await withdraw(u, item, userId); return res.json({ ok: true }); }
  if (!(await boardPeople()).some((p) => p.id === userId)) throw new HttpError(400, 'That person is not on the Church Board');
  await declare(u, item, userId, opt(req.body?.note, 300));
  res.status(201).json({ ok: true });
});

/** Members who declared an interest cannot vote: the votes cast may not exceed the members present minus those who declared. */
export const recusalGuard: RequestHandler = async (req, _res, next) => {
  if (req.method !== 'POST') return next();
  const id = String(req.params.id);
  const recused: any[] = await db.agendaRecusal.findMany({ where: { agendaItemId: id, withdrawnAt: null } });
  if (!recused.length) return next();
  const item = await db.agendaItem.findUnique({ where: { id }, include: { meeting: { include: { attendance: true } } } });
  const present: any[] = (item?.meeting?.attendance ?? []).filter((a: any) => a.status === 'PRESENT');
  const out = new Set<string>(recused.map((r) => r.userId as string));
  const eligible = present.filter((a) => !out.has(a.userId)).length;
  const cast = ['votesFor', 'votesAgainst', 'votesAbstain'].reduce((t, k) => t + (Number(req.body?.[k]) || 0), 0);
  if (present.length && cast > eligible) throw new HttpError(409, `${recused.length} member(s) declared an interest and cannot vote. At most ${eligible} vote(s) can be counted.`);
  next();
};