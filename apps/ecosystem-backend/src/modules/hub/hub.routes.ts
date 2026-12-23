import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { authenticate, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';

export const hubRoutes = Router();
hubRoutes.use(authenticate, requireRole('SYSTEM_ADMIN', 'CHURCH_ADMIN', 'CHURCH_CLERK', 'TREASURER', 'CELL_LEADER', 'CELL_SECRETARY', 'DEPARTMENT_LEADER', 'COMMITTEE_MEMBER', 'BOARD_MEMBER', 'MEMBER'));

const manages = (u: any) => u.roles.some((r: any) => ['CHURCH_CLERK', 'CHURCH_ADMIN'].includes(r.role));
const ids = (u: any, k: string): string[] => u.roles.map((r: any) => r[k]).filter(Boolean);
const text = (v: unknown) => String(v ?? '').trim().slice(0, 200);
const date = (s: string) => {
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) throw new HttpError(400, 'Choose a valid date');
  return d;
};

hubRoutes.get('/', async (_req, res) => {
  const u = res.locals.user, manage = manages(u), since = new Date(Date.now() - 30 * 864e5);
  const member = u.memberId ? await prisma.cellMembership.findMany({ where: { memberId: u.memberId, leftAt: null } }) : [];
  const events = await prisma.event.findMany({
    where: { startsAt: { gte: since }, ...(manage ? {} : { OR: [{ cellId: null, departmentId: null }, { cellId: { in: [...ids(u, 'cellId'), ...member.map((m) => m.cellId)] } }, { departmentId: { in: ids(u, 'departmentId') } }] }) },
    orderBy: { startsAt: 'asc' }, take: 200,
  });
  const board = u.roles.some((r: any) => r.role === 'BOARD_MEMBER');
  const meetings = await prisma.meeting.findMany({
    where: { startsAt: { gte: since }, status: { not: 'CANCELLED' }, ...(manage ? {} : { OR: [{ committeeId: { in: ids(u, 'committeeId') } }, ...(board ? [{ committee: { type: 'CHURCH_BOARD' as const } }] : [])] }) },
    orderBy: { startsAt: 'asc' }, take: 200,
  });
  const tasks = await prisma.task.findMany({ where: manage ? {} : { assigneeId: u.id }, orderBy: [{ completedAt: { sort: 'desc', nulls: 'first' } }, { dueAt: 'asc' }], take: 200 });
  const people = manage ? await prisma.user.findMany({ where: { status: 'ACTIVE', ...(u.roles.some((r: any) => r.role === 'SYSTEM_ADMIN') ? {} : { NOT: { OR: [{ isPrimary: true }, { roles: { some: { role: 'SYSTEM_ADMIN' as const, revokedAt: null } } }] } }) }, select: { id: true, fullName: true }, orderBy: { fullName: 'asc' } }) : [];
  const names = new Map(people.map((p) => [p.id, p.fullName]));
  res.json({
    manage, people,
    agenda: [
      ...events.map((e) => ({ id: e.id, kind: 'Event', title: e.title, at: e.startsAt, venue: e.venue })),
      ...meetings.map((m) => ({ id: m.id, kind: 'Meeting', title: m.title, at: m.startsAt, venue: m.venue })),
    ].sort((a, b) => +a.at - +b.at),
    tasks: tasks.map((t) => ({ ...t, assignee: names.get(t.assigneeId) ?? (t.assigneeId === u.id ? u.fullName : 'Another user') })),
    notifications: await prisma.notification.findMany({ where: { userId: u.id, channel: 'IN_APP' }, orderBy: { createdAt: 'desc' }, take: 20 }),
  });
});

hubRoutes.post('/events', async (req, res) => {
  const u = res.locals.user, title = text(req.body?.title);
  if (!manages(u)) throw new HttpError(403, 'Not allowed');
  if (!title) throw new HttpError(400, 'Title is required');
  const e = await prisma.event.create({ data: { title, venue: text(req.body?.venue) || null, startsAt: date(`${req.body?.startsAt}:00+03:00`), createdById: u.id } });
  await audit(u.id, 'EVENT_CREATE', 'Event', e.id);
  res.json(e);
});
hubRoutes.post('/events/:id/delete', async (req, res) => {
  const u = res.locals.user;
  if (!manages(u)) throw new HttpError(403, 'Not allowed');
  await prisma.event.delete({ where: { id: String(req.params.id) } });
  await audit(u.id, 'EVENT_DELETE', 'Event', String(req.params.id));
  res.json({ ok: true });
});
hubRoutes.post('/tasks', async (req, res) => {
  const u = res.locals.user, title = text(req.body?.title);
  if (!title) throw new HttpError(400, 'Title is required');
  const assigneeId = (manages(u) && String(req.body?.assigneeId ?? '')) || u.id;
  const t = await prisma.task.create({ data: { title, assigneeId, priority: ['LOW', 'HIGH'].includes(req.body?.priority) ? req.body.priority : 'NORMAL', dueAt: req.body?.due ? date(`${req.body.due}T23:59:00+03:00`) : null } });
  if (assigneeId !== u.id) await prisma.notification.create({ data: { userId: assigneeId, title: 'New task', body: title, status: 'SENT', sentAt: new Date() } });
  await audit(u.id, 'TASK_CREATE', 'Task', t.id);
  res.json(t);
});
hubRoutes.post('/tasks/:id/toggle', async (req, res) => {
  const u = res.locals.user;
  const t = await prisma.task.findUnique({ where: { id: String(req.params.id) } });
  if (!t || (t.assigneeId !== u.id && !manages(u))) throw new HttpError(404, 'Task not found');
  await prisma.task.update({ where: { id: t.id }, data: { completedAt: t.completedAt ? null : new Date() } });
  await audit(u.id, 'TASK_TOGGLE', 'Task', t.id);
  res.json({ ok: true });
});
hubRoutes.post('/tasks/:id/delete', async (req, res) => {
  const u = res.locals.user, id = String(req.params.id);
  if (!manages(u)) throw new HttpError(403, 'Not allowed');
  await prisma.task.delete({ where: { id } });
  await audit(u.id, 'TASK_DELETE', 'Task', id);
  res.json({ ok: true });
});
async function ownTask(u: any, id: string) {
  const t = await prisma.task.findUnique({ where: { id } });
  if (!t || (t.assigneeId !== u.id && !manages(u))) throw new HttpError(404, 'Task not found');
  return t;
}
hubRoutes.post('/tasks/:id/move', async (req, res) => {
  const u = res.locals.user, t = await ownTask(u, String(req.params.id)), status = String(req.body?.status);
  if (!['TODO', 'DOING', 'DONE'].includes(status)) throw new HttpError(400, 'Choose a column');
  await prisma.task.update({ where: { id: t.id }, data: { status, completedAt: status === 'DONE' ? t.completedAt ?? new Date() : null } });
  await audit(u.id, 'TASK_MOVE', 'Task', t.id, { status });
  res.json({ ok: true });
});
hubRoutes.post('/tasks/:id/checklist', async (req, res) => {
  const u = res.locals.user, t = await ownTask(u, String(req.params.id));
  const items = (Array.isArray(req.body?.items) ? req.body.items : []).slice(0, 30).map((x: any) => ({ text: text(x?.text), done: !!x?.done })).filter((x: any) => x.text);
  await prisma.task.update({ where: { id: t.id }, data: { checklist: items } });
  await audit(u.id, 'TASK_CHECKLIST', 'Task', t.id);
  res.json({ ok: true });
});
hubRoutes.post('/notifications/read', async (_req, res) => {
  await prisma.notification.updateMany({ where: { userId: res.locals.user.id, readAt: null }, data: { readAt: new Date() } });
  res.json({ ok: true });
});