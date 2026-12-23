import { Router } from 'express';
import { HttpError } from '../../middleware/errorHandler';
import { signedIn, staff, text } from '../../lib/guards';
import { db, live, tellUsers } from './board.lib';

const DAYS = Number(process.env.AGENDA_CUTOFF_DAYS ?? 5);
export const cutoff = (startsAt: Date) => new Date(startsAt.getTime() - DAYS * 864e5);
const upcoming = () => db.meeting.findMany({ where: { committee: { type: 'CHURCH_BOARD' }, status: 'SCHEDULED', startsAt: { gte: new Date() } }, orderBy: { startsAt: 'asc' } });
export const nextBoardMeeting = async (): Promise<any> => (await upcoming())[0] ?? null;

/** Approved items (SCHEDULED, no meeting) join the first Board meeting whose deadline they met. The Clerk's own items have no deadline. */
export async function attachApproved() {
  const meetings: any[] = await upcoming();
  if (!meetings.length) return;
  const items: any[] = await db.agendaItem.findMany({ where: { status: 'SCHEDULED', meetingId: null, committee: { type: 'CHURCH_BOARD' } } });
  for (const i of items) {
    const sent = await db.approvalAction.findFirst({ where: { entity: 'AgendaItem', entityId: i.id, action: 'submit' }, orderBy: { createdAt: 'desc' } });
    const at: Date = sent?.createdAt ?? i.createdAt;
    const m = meetings.find((x) => i.kind === 'CLERK' || at <= cutoff(x.startsAt));
    if (m) await db.agendaItem.updateMany({ where: { id: i.id, status: 'SCHEDULED', meetingId: null }, data: { meetingId: m.id } });
  }
}

/** Departments with neither an agenda item since the last closed meeting nor a "nothing to report" for the next one. */
export async function missingDepartments(next: any): Promise<{ id: string; name: string }[]> {
  const last = await db.meeting.findFirst({ where: { committee: { type: 'CHURCH_BOARD' }, status: 'CLOSED' }, orderBy: { closedAt: 'desc' } });
  const [sent, nil, depts] = await Promise.all([
    db.agendaItem.findMany({ where: { departmentId: { not: null }, status: { notIn: ['DRAFT', 'WITHDRAWN'] }, updatedAt: { gt: last?.closedAt ?? new Date(0) } }, select: { departmentId: true } }),
    next ? db.approvalAction.findMany({ where: { entity: 'nil-report', entityId: { startsWith: `${next.id}:` } } }) : [],
    db.department.findMany({ where: { archivedAt: null }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
  ]);
  const done = new Set([...sent.map((s: any) => s.departmentId), ...nil.map((n: any) => n.entityId.split(':')[1])]);
  return depts.filter((d: any) => !done.has(d.id));
}

export async function remindMissing(next: any) {
  const by = cutoff(next.startsAt).toLocaleDateString('en-GB', { timeZone: 'Africa/Nairobi', dateStyle: 'full' });
  let told = 0;
  for (const d of await missingDepartments(next)) {
    const rows: any[] = await db.roleAssignment.findMany({ where: { role: 'DEPARTMENT_LEADER', departmentId: d.id, ...live() }, select: { userId: true } });
    if (!rows.length) continue;
    await tellUsers(rows.map((r) => r.userId), 'Agenda reminder', `Crater SDA: ${d.name} has not submitted for "${next.title}". Send your agenda or "nothing to report" by ${by}.`);
    told++;
  }
  return told;
}

export const agendaFlowRoutes = Router();
agendaFlowRoutes.get('/status', ...signedIn, staff('CHURCH_CLERK'), async (_req, res) => {
  await attachApproved();
  const next = await nextBoardMeeting();
  const [pending, waiting, missing] = await Promise.all([
    db.agendaItem.findMany({ where: { status: { in: ['SUBMITTED', 'UNDER_REVIEW'] }, committee: { type: 'CHURCH_BOARD' } }, include: { department: { select: { name: true } } }, orderBy: { createdAt: 'asc' } }),
    db.agendaItem.count({ where: { status: 'SCHEDULED', meetingId: null, committee: { type: 'CHURCH_BOARD' } } }),
    missingDepartments(next),
  ]);
  res.json({
    next: next && { title: next.title, startsAt: next.startsAt, deadline: cutoff(next.startsAt) },
    waiting,
    pending: pending.map((p: any) => ({ id: p.id, title: p.title, background: p.background, status: p.status, department: p.department?.name ?? 'Church Clerk' })),
    missing: missing.map((d) => d.name),
  });
});
agendaFlowRoutes.post('/remind', ...signedIn, staff('CHURCH_CLERK'), async (_req, res) => {
  const next = await nextBoardMeeting();
  if (!next) throw new HttpError(409, 'Schedule a Board meeting first');
  res.json({ told: await remindMissing(next) });
});

const myDepts = (u: any): string[] => u.roles.filter((r: any) => r.role === 'DEPARTMENT_LEADER' && r.departmentId).map((r: any) => r.departmentId);
agendaFlowRoutes.get('/mine', ...signedIn, async (_req, res) => {
  const next = await nextBoardMeeting();
  const missing = new Set((await missingDepartments(next)).map((d) => d.id));
  const depts: any[] = await db.department.findMany({ where: { id: { in: myDepts(res.locals.user) }, archivedAt: null }, select: { id: true, name: true } });
  res.json({ next: next && { title: next.title, deadline: cutoff(next.startsAt) }, departments: depts.map((d) => ({ ...d, outstanding: missing.has(d.id) })) });
});
agendaFlowRoutes.post('/nil', ...signedIn, async (req, res) => {
  const u = res.locals.user, departmentId = text(req.body?.departmentId, 'Department', 60);
  if (!myDepts(u).includes(departmentId)) throw new HttpError(403, 'Only the department leader can do this');
  const next = await nextBoardMeeting();
  if (!next) throw new HttpError(409, 'No Board meeting is scheduled yet');
  const entityId = `${next.id}:${departmentId}`;
  if (!(await db.approvalAction.findFirst({ where: { entity: 'nil-report', entityId } })))
    await db.approvalAction.create({ data: { entity: 'nil-report', entityId, action: 'nil', toStatus: 'NIL', actorId: u.id } });
  res.json({ ok: true });
});
