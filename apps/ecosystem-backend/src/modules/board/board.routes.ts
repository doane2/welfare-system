import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { HttpError } from '../../middleware/errorHandler';
import { dateOnly, iso, opt, signedIn, staff, text } from '../../lib/guards';
import { messageMember } from '../../services/messenger';
import { db, OFFICES, OFFICE_LABEL, live, has, leadsDept, flag, J, nairobiWhen, ensureAccount, tellUsers, boardCommittee, boardEntries, syncBoard, searchMembers, inBoardOrder } from './board.lib';
import { syncBudgetAgendas } from './hooks';
import { attachApproved } from './agenda.flow';

export const boardRoutes = Router();
boardRoutes.use(...signedIn);
const clerk = staff('CHURCH_CLERK');
const viewer = (u: any) => { if (!has(u, 'CHURCH_CLERK', 'BOARD_MEMBER')) throw new HttpError(403, 'Only Church Board members can open this'); };
const nameMap = async (memberIds: string[]) => new Map<string, string>(((await db.member.findMany({ where: { id: { in: [...new Set(memberIds)] } }, select: { id: true, fullName: true } })) as any[]).map((m) => [m.id, m.fullName]));

// ---------- register search (Clerk, Administrator, department leaders) ----------
boardRoutes.get('/members/search', async (req, res) => {
  if (!has(res.locals.user, 'CHURCH_CLERK', 'CHURCH_ADMIN', 'DEPARTMENT_LEADER')) throw new HttpError(403, 'Not allowed');
  res.json(await searchMembers(String(req.query.q ?? '').trim()));
});

// ---------- pastoral council: visible to every signed-in member ----------
boardRoutes.get('/pastoral-council', async (_req, res) => {
  const offices: any[] = await db.churchOffice.findMany({ where: { ...live(), office: { in: ['PASTOR', 'ELDER'] } }, orderBy: { startsAt: 'asc' } });
  const charges: any[] = await db.elderCharge.findMany({ where: { revokedAt: null } });
  const depts: any[] = await db.department.findMany({ where: { id: { in: charges.map((c) => c.departmentId) } }, select: { id: true, name: true } });
  const dn = new Map<string, string>(depts.map((d) => [d.id, d.name]));
  const names = await nameMap(offices.map((o) => o.memberId));
  res.json({
    pastors: offices.filter((o) => o.office === 'PASTOR').sort((a, b) => Number(b.isChair) - Number(a.isChair))
      .map((o) => ({ id: o.id, name: names.get(o.memberId) ?? 'Unknown', isChair: o.isChair, since: iso(o.startsAt) })),
    elders: offices.filter((o) => o.office === 'ELDER').map((o) => ({
      id: o.id, name: (names.get(o.memberId) ?? 'Unknown') + (o.title ? `, ${o.title}` : ''), since: iso(o.startsAt),
      departments: charges.filter((c) => c.elderMemberId === o.memberId).map((c) => dn.get(c.departmentId) ?? 'Department'),
    })),
  });
});

// ---------- Board roster and offices ----------
boardRoutes.get('/roster', async (_req, res) => {
  const u = res.locals.user; viewer(u);
  const manage = has(u, 'CHURCH_CLERK');
  if (manage) await syncBoard();
  const entries = await boardEntries();
  let offices: any[] = [];
  if (manage || has(u, 'CHURCH_ADMIN')) {
    const rows: any[] = await db.churchOffice.findMany({ where: { revokedAt: null }, orderBy: [{ office: 'asc' }, { startsAt: 'asc' }] });
    const charges: any[] = await db.elderCharge.findMany({ where: { revokedAt: null } });
    const depts: any[] = await db.department.findMany({ where: { id: { in: charges.map((c) => c.departmentId) } }, select: { id: true, name: true } });
    const dn = new Map<string, string>(depts.map((d) => [d.id, d.name]));
    const names = await nameMap(rows.map((r) => r.memberId));
    const now = new Date(), soon = now.getTime() + 60 * 864e5;
    offices = rows.map((r) => ({
      id: r.id, memberId: r.memberId, name: names.get(r.memberId) ?? 'Unknown', office: r.office, label: r.title || (OFFICE_LABEL[r.office] ?? r.office), isChair: r.isChair,
      startsAt: r.startsAt, endsAt: r.endsAt, state: r.endsAt && r.endsAt <= now ? 'EXPIRED' : r.startsAt > now ? 'UPCOMING' : 'ACTIVE',
      expiring: !!r.endsAt && r.endsAt.getTime() < soon && r.endsAt > now,
      inCharge: r.office === 'ELDER' ? charges.filter((c) => c.elderMemberId === r.memberId).map((c) => dn.get(c.departmentId) ?? 'Department') : [],
    }));
  }
  res.json({ canManage: manage, entries: entries.map((e) => ({ key: e.key, name: e.name, titles: e.titles, tags: e.tags, rank: e.rank, isChair: e.isChair, endsAt: e.endsAt })), offices });
});

const grantPastoral = async (userId: string, by: string) => {
  if (!(await db.pastoralAccess.findFirst({ where: { userId, revokedAt: null } }))) await db.pastoralAccess.create({ data: { userId, grantedById: by } });
};

boardRoutes.post('/offices', clerk, async (req, res) => {
  const actor = res.locals.user, b = req.body ?? {};
  const office = OFFICES.find((o) => o === b.office);
  if (!office) throw new HttpError(400, 'Choose Pastor, Elder, Deacon or Deaconess');
  const memberId = text(b.memberId, 'Member', 60);
  const startsAt = b.startsOn ? dateOnly(b.startsOn, 'Start date') : new Date();
  const endsAt = b.endsOn ? dateOnly(b.endsOn, 'End date') : null;
  if (endsAt && endsAt <= startsAt) throw new HttpError(400, 'The term must end after it starts');
  const chair = office === 'PASTOR' && flag(b.isChair);
  const out = await prisma.$transaction(async (tx: any) => {
    const acc = await ensureAccount(memberId, tx);
    if (await tx.churchOffice.findFirst({ where: { memberId, office, revokedAt: null } })) throw new HttpError(409, `${acc.member.fullName} already holds this office`);
    if (chair) await tx.churchOffice.updateMany({ where: { office: 'PASTOR', isChair: true, revokedAt: null }, data: { isChair: false } });
    const row = await tx.churchOffice.create({ data: { memberId, office, isChair: chair, startsAt, endsAt, addedById: actor.id, title: office === 'ELDER' ? opt(b.title, 60) : null } });
    if (row.title === 'First Elder') await tx.churchOffice.updateMany({ where: { office: 'ELDER', title: 'First Elder', revokedAt: null, id: { not: row.id } }, data: { title: null } });
    await audit(actor.id, 'board.office.add', 'ChurchOffice', row.id, J({ memberId, office, name: acc.member.fullName }), tx);
    return acc;
  }, { timeout: 15000 });
  if (office === 'PASTOR' || office === 'ELDER') await grantPastoral(out.user.id, actor.id);
  await syncBoard();
  await tellUsers([out.user.id], 'Church Board appointment', `Crater SDA: you have been added to the Church Board as ${OFFICE_LABEL[office]}${chair ? ' (Chairman)' : ''}.`);
  res.status(201).json({ ok: true, temporaryPassword: out.temporaryPassword });
});

boardRoutes.post('/offices/:id/update', clerk, async (req, res) => {
  const id = String(req.params.id), b = req.body ?? {};
  const row = await db.churchOffice.findFirst({ where: { id, revokedAt: null } });
  if (!row) throw new HttpError(404, 'Office not found');
  const data: any = {};
  if (b.endsOn !== undefined) { data.endsAt = b.endsOn ? dateOnly(b.endsOn, 'End date') : null; if (data.endsAt && data.endsAt <= row.startsAt) throw new HttpError(400, 'The term must end after it starts'); }
  if (b.isChair !== undefined && row.office === 'PASTOR') {
    data.isChair = flag(b.isChair);
    if (data.isChair) await db.churchOffice.updateMany({ where: { office: 'PASTOR', isChair: true, revokedAt: null, id: { not: id } }, data: { isChair: false } });
  }
  if (b.title !== undefined && row.office === 'ELDER') data.title = opt(b.title, 60);
  if (data.title === 'First Elder') await db.churchOffice.updateMany({ where: { office: 'ELDER', title: 'First Elder', revokedAt: null, id: { not: id } }, data: { title: null } });
  if (!Object.keys(data).length) throw new HttpError(400, 'Nothing to change');
  await db.churchOffice.update({ where: { id }, data });
  await audit(res.locals.user.id, 'board.office.update', 'ChurchOffice', id, J(data));
  await syncBoard();
  res.json({ ok: true });
});

boardRoutes.post('/offices/:id/revoke', clerk, async (req, res) => {
  const id = String(req.params.id), reason = text(req.body?.reason, 'A reason', 500);
  const row = await db.churchOffice.findFirst({ where: { id, revokedAt: null } });
  if (!row) throw new HttpError(404, 'Office not found');
  await db.churchOffice.update({ where: { id }, data: { revokedAt: new Date(), revokeReason: reason, isChair: false } });
  if (row.office === 'ELDER') await db.elderCharge.updateMany({ where: { elderMemberId: row.memberId, revokedAt: null }, data: { revokedAt: new Date(), revokeReason: 'Elder office ended' } });
  if (row.office === 'PASTOR' || row.office === 'ELDER') {
    const still = await db.churchOffice.findFirst({ where: { memberId: row.memberId, office: { in: ['PASTOR', 'ELDER'] }, revokedAt: null } });
    const user = await db.user.findUnique({ where: { memberId: row.memberId } });
    if (!still && user) await db.pastoralAccess.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date(), revokeReason: 'Left the pastoral council' } });
  }
  await audit(res.locals.user.id, 'board.office.revoke', 'ChurchOffice', id, { reason, office: row.office });
  await syncBoard();
  res.json({ ok: true });
});

// ---------- elders in charge of departments ----------
boardRoutes.get('/departments/:id/elders', async (req, res) => {
  const u = res.locals.user, id = String(req.params.id);
  const canManage = has(u, 'CHURCH_CLERK') || leadsDept(u, id);
  if (!canManage && !has(u, 'CHURCH_ADMIN', 'BOARD_MEMBER')) throw new HttpError(403, 'Not allowed');
  const charges: any[] = await db.elderCharge.findMany({ where: { departmentId: id, revokedAt: null }, orderBy: { createdAt: 'asc' } });
  const elders: any[] = await db.churchOffice.findMany({ where: { office: 'ELDER', ...live() } });
  const names = await nameMap([...charges.map((c) => c.elderMemberId), ...elders.map((e) => e.memberId)]);
  const taken = new Set<string>(charges.map((c) => c.elderMemberId));
  res.json({
    canManage,
    charges: charges.map((c) => ({ id: c.id, elder: names.get(c.elderMemberId) ?? 'Unknown', since: iso(c.createdAt) })),
    available: elders.filter((e) => !taken.has(e.memberId)).map((e) => ({ memberId: e.memberId, name: names.get(e.memberId) ?? 'Unknown' })),
  });
});

boardRoutes.post('/departments/:id/elders', async (req, res) => {
  const u = res.locals.user, id = String(req.params.id);
  if (!(has(u, 'CHURCH_CLERK') || leadsDept(u, id))) throw new HttpError(403, 'Only the Church Clerk or the department leader can do this');
  const dept = await db.department.findUnique({ where: { id } });
  if (!dept || dept.archivedAt) throw new HttpError(404, 'Department not found');
  const elderMemberId = text(req.body?.elderMemberId, 'Elder', 60);
  if (!(await db.churchOffice.findFirst({ where: { memberId: elderMemberId, office: 'ELDER', ...live() } }))) throw new HttpError(400, 'That member is not a serving elder. The Church Clerk adds elders first');
  if (await db.elderCharge.findFirst({ where: { departmentId: id, elderMemberId, revokedAt: null } })) throw new HttpError(409, 'Already the elder in charge of this department');
  const row = await db.elderCharge.create({ data: { elderMemberId, departmentId: id, appointedById: u.id } });
  await audit(u.id, 'board.elder.assign', 'Department', id, { elderMemberId });
  const user = await db.user.findUnique({ where: { memberId: elderMemberId } });
  if (user) await tellUsers([user.id], 'Elder in charge', `Crater SDA: you are now the elder in charge of ${dept.name}.`);
  res.status(201).json({ id: row.id });
});

boardRoutes.post('/elder-charges/:id/revoke', async (req, res) => {
  const u = res.locals.user;
  const c = await db.elderCharge.findFirst({ where: { id: String(req.params.id), revokedAt: null } });
  if (!c) throw new HttpError(404, 'Not found');
  if (!(has(u, 'CHURCH_CLERK') || leadsDept(u, c.departmentId))) throw new HttpError(403, 'Not allowed');
  await db.elderCharge.update({ where: { id: c.id }, data: { revokedAt: new Date(), revokeReason: opt(req.body?.reason, 300) } });
  await audit(u.id, 'board.elder.unassign', 'Department', c.departmentId, { elderMemberId: c.elderMemberId });
  res.json({ ok: true });
});

// ---------- agenda for the next Board meeting: likes and comments ----------
const VISIBLE = ['SCHEDULED', 'DECIDED'];
const visibleItem = async (id: string) => {
  const i = await db.agendaItem.findFirst({ where: { id, status: { in: VISIBLE }, committee: { type: 'CHURCH_BOARD' } } });
  if (!i) throw new HttpError(404, 'Agenda item not found');
  return i;
};

boardRoutes.get('/agenda', async (_req, res) => {
  const u = res.locals.user; viewer(u);
  await syncBudgetAgendas().catch(() => {});
  const items: any[] = await db.agendaItem.findMany({
    where: { status: { in: VISIBLE }, committee: { type: 'CHURCH_BOARD' } },
    include: { department: { select: { name: true } }, meeting: { select: { id: true, title: true, startsAt: true, status: true } } }, orderBy: { updatedAt: 'desc' }, take: 100,
  });
  const ids = items.map((i) => i.id);
  const likes: any[] = await db.agendaReaction.findMany({ where: { agendaItemId: { in: ids } } });
  const comments: any[] = await db.agendaComment.findMany({ where: { agendaItemId: { in: ids }, deletedAt: null }, orderBy: { createdAt: 'asc' } });
  const users: any[] = await db.user.findMany({ where: { id: { in: [...new Set<string>(comments.map((c) => c.userId))] } }, select: { id: true, fullName: true } });
  const un = new Map<string, string>(users.map((x) => [x.id, x.fullName]));
  const isClerk = has(u, 'CHURCH_CLERK');
  const next = await db.meeting.findFirst({ where: { committee: { type: 'CHURCH_BOARD' }, status: 'SCHEDULED', startsAt: { gte: new Date() } }, orderBy: { startsAt: 'asc' } });
  res.json({
    me: { id: u.id, isClerk },
    next: next ? { id: next.id, title: next.title, startsAt: next.startsAt, venue: next.venue } : null,
    items: items.map((i) => ({
      id: i.id, title: i.title, background: i.background, departmentDecision: i.departmentDecision, boardDecision: i.boardDecision, status: i.status, kind: i.kind,
      department: i.department?.name ?? null, meeting: i.meeting, updatedAt: i.updatedAt,
      likes: likes.filter((l) => l.agendaItemId === i.id).length, liked: likes.some((l) => l.agendaItemId === i.id && l.userId === u.id),
      comments: comments.filter((c) => c.agendaItemId === i.id).map((c) => ({
        id: c.id, body: c.body, by: un.get(c.userId) ?? 'Unknown', at: c.createdAt, editedAt: c.editedAt, mine: c.userId === u.id, canEdit: c.userId === u.id || isClerk,
      })),
    })),
  });
});

boardRoutes.post('/agenda', clerk, async (req, res) => {
  const b = req.body ?? {};
  const board = await boardCommittee();
  const item = await db.agendaItem.create({
    data: { committeeId: board.id, title: text(b.title, 'Title', 200), background: opt(b.background, 4000), status: 'SCHEDULED', submittedById: res.locals.user.id, kind: 'CLERK' },
  });
  await audit(res.locals.user.id, 'AGENDA_CREATE', 'AgendaItem', item.id);
  await attachApproved();
  res.status(201).json({ id: item.id });
});

boardRoutes.post('/agenda/:id/like', async (req, res) => {
  const u = res.locals.user; viewer(u);
  const item = await visibleItem(String(req.params.id));
  const where = { agendaItemId_userId: { agendaItemId: item.id, userId: u.id } };
  if (await db.agendaReaction.findUnique({ where })) await db.agendaReaction.delete({ where });
  else await db.agendaReaction.create({ data: { agendaItemId: item.id, userId: u.id } });
  res.json({ ok: true });
});

boardRoutes.post('/agenda/:id/comments', async (req, res) => {
  const u = res.locals.user; viewer(u);
  const item = await visibleItem(String(req.params.id));
  await db.agendaComment.create({ data: { agendaItemId: item.id, userId: u.id, body: text(req.body?.body, 'Comment', 1000) } });
  res.status(201).json({ ok: true });
});

const ownComment = async (u: any, id: string) => {
  const c = await db.agendaComment.findFirst({ where: { id, deletedAt: null } });
  if (!c) throw new HttpError(404, 'Comment not found');
  if (c.userId !== u.id && !has(u, 'CHURCH_CLERK')) throw new HttpError(403, 'You can only change your own comments');
  return c;
};
boardRoutes.post('/comments/:id/edit', async (req, res) => {
  const u = res.locals.user, c = await ownComment(u, String(req.params.id));
  await db.agendaComment.update({ where: { id: c.id }, data: { body: text(req.body?.body, 'Comment', 1000), editedAt: new Date() } });
  if (c.userId !== u.id) await audit(u.id, 'board.comment.moderate', 'AgendaComment', c.id, { action: 'edit' });
  res.json({ ok: true });
});
boardRoutes.post('/comments/:id/delete', async (req, res) => {
  const u = res.locals.user, c = await ownComment(u, String(req.params.id));
  await db.agendaComment.update({ where: { id: c.id }, data: { deletedAt: new Date(), deletedById: u.id } });
  if (c.userId !== u.id) await audit(u.id, 'board.comment.moderate', 'AgendaComment', c.id, { action: 'delete' });
  res.json({ ok: true });
});

// ---------- Board meetings: responses and the live attendance roll ----------
async function expectedBoard(): Promise<{ id: string; fullName: string }[]> {
  const roles: any[] = await db.roleAssignment.findMany({ where: { role: 'BOARD_MEMBER', ...live() }, include: { user: { select: { id: true, fullName: true } } } });
  return inBoardOrder([...new Map<string, any>(roles.map((r) => [r.user.id, r.user])).values()], (p: any) => p.id);
}
const STATES = ['PRESENT', 'ABSENT', 'APOLOGY'];

boardRoutes.get('/meetings', async (_req, res) => {
  const u = res.locals.user; viewer(u);
  const manage = has(u, 'CHURCH_CLERK', 'CHURCH_ADMIN');
  const now = new Date();
  const list: any[] = await db.meeting.findMany({
    where: { committee: { type: 'CHURCH_BOARD' }, status: { in: ['SCHEDULED', 'IN_PROGRESS', 'CLOSED'] }, startsAt: { gte: new Date(now.getTime() - 90 * 864e5) } },
    include: { committee: true, attendance: true }, orderBy: { startsAt: 'desc' }, take: 15,
  });
  const rsvps: any[] = await db.meetingRsvp.findMany({ where: { meetingId: { in: list.map((m) => m.id) } } });
  const people = await expectedBoard();
  const extra: string[] = list.flatMap((m) => m.attendance.map((a: any) => a.userId as string));
  const others: any[] = await db.user.findMany({ where: { id: { in: [...new Set<string>(extra)] } }, select: { id: true, fullName: true } });
  const names = new Map<string, string>([...people.map((p) => [p.id, p.fullName] as [string, string]), ...others.map((p) => [p.id, p.fullName] as [string, string])]);
  const at = (id: string) => people.findIndex((p) => p.id === id) + 1 || 999;
  const meetings = list.map((m) => {
    const ids: string[] = m.status === 'CLOSED' ? m.attendance.map((a: any) => a.userId as string).sort((x: string, y: string) => at(x) - at(y)) : people.map((p) => p.id);
    const roll = ids.map((uid) => {
      const a = m.attendance.find((x: any) => x.userId === uid)?.status ?? null;
      const r = rsvps.find((x) => x.meetingId === m.id && x.userId === uid);
      return { userId: uid, name: names.get(uid) ?? 'Unknown', rsvp: r?.status ?? null, attendance: a, final: a ?? r?.status ?? null, note: r?.note ?? null };
    });
    const count = (s: string | null) => roll.filter((x) => x.final === s).length;
    const mine = roll.find((x) => x.userId === u.id);
    return {
      id: m.id, title: m.title, startsAt: m.startsAt, venue: m.venue, status: m.status, quorum: m.committee.quorum,
      counts: { present: count('PRESENT'), absent: count('ABSENT'), apology: count('APOLOGY'), pending: count(null), total: roll.length },
      mine: mine ? { rsvp: mine.rsvp, final: mine.final } : null,
      canRespond: ['SCHEDULED', 'IN_PROGRESS'].includes(m.status) && people.some((p) => p.id === u.id),
      roll: manage ? roll : undefined,
    };
  });
  res.json({ canManage: has(u, 'CHURCH_CLERK'), meetings });
});

const boardMeeting = async (id: string) => {
  const m = await db.meeting.findFirst({ where: { id, committee: { type: 'CHURCH_BOARD' } }, include: { committee: true } });
  if (!m) throw new HttpError(404, 'Meeting not found');
  return m;
};

boardRoutes.post('/meetings/:id/respond', async (req, res) => {
  const u = res.locals.user; viewer(u);
  const m = await boardMeeting(String(req.params.id));
  const status = String(req.body?.status);
  if (!STATES.includes(status)) throw new HttpError(400, 'Choose present, absent or absent with apology');
  if (!['SCHEDULED', 'IN_PROGRESS'].includes(m.status)) throw new HttpError(409, 'This meeting is no longer taking responses');
  if (!(await expectedBoard()).some((p) => p.id === u.id)) throw new HttpError(403, 'You are not on the Church Board');
  const note = opt(req.body?.note, 300);
  await db.meetingRsvp.upsert({ where: { meetingId_userId: { meetingId: m.id, userId: u.id } }, create: { meetingId: m.id, userId: u.id, status, note, byId: u.id }, update: { status, note, byId: u.id } });
  if (m.status === 'IN_PROGRESS') await db.meetingAttendance.upsert({ where: { meetingId_userId: { meetingId: m.id, userId: u.id } }, create: { meetingId: m.id, userId: u.id, status }, update: { status } });
  await audit(u.id, 'MEETING_RESPOND', 'Meeting', m.id, { status });
  res.json({ ok: true });
});

boardRoutes.post('/meetings/:id/mark', clerk, async (req, res) => {
  const u = res.locals.user, m = await boardMeeting(String(req.params.id));
  const userId = String(req.body?.userId ?? ''), status = String(req.body?.status);
  if (!STATES.includes(status)) throw new HttpError(400, 'Invalid status');
  if (m.status === 'CANCELLED') throw new HttpError(409, 'This meeting was cancelled');
  if (!(await expectedBoard()).some((p) => p.id === userId) && !(await db.meetingAttendance.findFirst({ where: { meetingId: m.id, userId } }))) throw new HttpError(400, 'That person is not on the Board');
  if (m.status === 'SCHEDULED') await db.meetingRsvp.upsert({ where: { meetingId_userId: { meetingId: m.id, userId } }, create: { meetingId: m.id, userId, status, byId: u.id }, update: { status, byId: u.id } });
  else await db.meetingAttendance.upsert({ where: { meetingId_userId: { meetingId: m.id, userId } }, create: { meetingId: m.id, userId, status }, update: { status } });
  await audit(u.id, 'MEETING_ATTENDANCE', 'Meeting', m.id, { userId, status, by: 'clerk' });
  res.json({ ok: true });
});

// ---------- church business meetings ----------
boardRoutes.get('/business', async (_req, res) => {
  const u = res.locals.user; viewer(u);
  const rows: any[] = await db.businessMeeting.findMany({ orderBy: { startsAt: 'desc' }, take: 30 });
  const now = new Date();
  res.json({ canManage: has(u, 'CHURCH_CLERK'), items: rows.map((r) => ({ ...r, state: r.status === 'CANCELLED' ? 'CANCELLED' : r.startsAt < now ? 'HELD' : 'UPCOMING' })) });
});

async function tellMembers(kind: string, subject: string, body: string, relatedId: string) {
  const ms: any[] = await db.member.findMany({ where: { status: 'ACTIVE', OR: [{ phone: { not: null } }, { email: { not: null } }] }, select: { id: true }, take: 5000 });
  for (const m of ms) await messageMember(m.id, kind, {}, { text: body, subject, related: ['BusinessMeeting', relatedId], once: true }).catch(() => null);
}

boardRoutes.post('/business', clerk, async (req, res) => {
  const u = res.locals.user, b = req.body ?? {};
  const title = text(b.title, 'Title', 160), venue = text(b.venue, 'Venue', 200);
  const date = String(b.date ?? '').slice(0, 10), time = String(b.time || '10:00').slice(0, 5);
  dateOnly(date, 'Date');
  const startsAt = new Date(`${date}T${time}:00+03:00`);
  if (Number.isNaN(+startsAt)) throw new HttpError(400, 'Enter a valid time');
  if (startsAt < new Date()) throw new HttpError(400, 'The meeting must be in the future');
  const picked: any[] = Array.isArray(b.agendaItemIds) && b.agendaItemIds.length
    ? await db.agendaItem.findMany({ where: { id: { in: b.agendaItemIds.map(String) } }, select: { title: true, background: true } }) : [];
  const typed = String(b.agendaText ?? '').split('\n').map((s) => s.trim()).filter(Boolean).map((t) => ({ title: t.slice(0, 200), background: undefined }));
  const items = [...picked.map((p) => ({ title: p.title, background: p.background ?? undefined })), ...typed];
  if (!items.length) throw new HttpError(400, 'Add at least one agenda item');
  // The notice stays on the Announcements page until midnight at the end of the meeting day (Nairobi time).
  const expiresAt = new Date(new Date(`${date}T00:00:00+03:00`).getTime() + 864e5);
  const bodyText = `Church Business Meeting\nDate: ${nairobiWhen(startsAt)}\nVenue: ${venue}\n\nAgenda:\n${items.map((i, n) => `${n + 1}. ${i.title}${i.background ? `\n   ${String(i.background).slice(0, 300)}` : ''}`).join('\n')}${opt(b.note, 600) ? `\n\n${opt(b.note, 600)}` : ''}`;
  const bm = await prisma.$transaction(async (tx: any) => {
    const m = await tx.businessMeeting.create({ data: { title, startsAt, venue, items: J(items), note: opt(b.note, 600), createdById: u.id } });
    const a = await tx.announcement.create({ data: { title: `Church Business Meeting: ${title}`, body: bodyText, publishedAt: new Date(), expiresAt, createdById: u.id, kind: 'BUSINESS_MEETING', refId: m.id } });
    await tx.businessMeeting.update({ where: { id: m.id }, data: { announcementId: a.id } });
    await audit(u.id, 'board.business.create', 'BusinessMeeting', m.id, J({ title, startsAt }), tx);
    return m;
  });
  const short = `Crater SDA: Church Business Meeting, ${nairobiWhen(startsAt)}, ${venue}. ${items.length} agenda item(s). Open Announcements in the church portal for the agenda.`;
  tellMembers('business_meeting', `Church Business Meeting: ${title}`, short, bm.id).catch((e) => console.error('[business notify]', e?.message));
  res.status(201).json({ id: bm.id });
});

boardRoutes.post('/business/:id/cancel', clerk, async (req, res) => {
  const u = res.locals.user, id = String(req.params.id), reason = text(req.body?.reason, 'A reason', 300);
  const bm = await db.businessMeeting.findUnique({ where: { id } });
  if (!bm || bm.status !== 'SCHEDULED') throw new HttpError(409, 'Only an upcoming meeting can be cancelled');
  await db.businessMeeting.update({ where: { id }, data: { status: 'CANCELLED', cancelReason: reason } });
  if (bm.announcementId) await db.announcement.updateMany({ where: { id: bm.announcementId }, data: { expiresAt: new Date() } });
  await audit(u.id, 'board.business.cancel', 'BusinessMeeting', id, { reason });
  tellMembers('business_meeting_cancel', `Cancelled: ${bm.title}`, `Crater SDA: the Church Business Meeting "${bm.title}" planned for ${nairobiWhen(bm.startsAt)} has been cancelled. ${reason}`, `${id}-cancel`).catch(() => {});
  res.json({ ok: true });
});