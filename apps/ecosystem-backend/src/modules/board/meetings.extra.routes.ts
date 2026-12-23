import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { HttpError } from '../../middleware/errorHandler';
import { signedIn, staff } from '../../lib/guards';
import { db, live } from './board.lib';
import { endRoom } from '../meetings/live.routes';

/** Mounted before the original meeting routes. Opening copies members\u2019 responses into attendance; closing registers everyone who did not respond. */
export const meetingExtraRoutes = Router();

async function expectedFor(c: { id: string; type: string }): Promise<string[]> {
  const roles: any[] = await db.roleAssignment.findMany({
    where: { ...live(), ...(c.type === 'CHURCH_BOARD' ? { role: 'BOARD_MEMBER' } : { role: 'COMMITTEE_MEMBER', committeeId: c.id }) }, select: { userId: true },
  });
  return [...new Set<string>(roles.map((r) => r.userId))];
}

/** Pre-filled minutes: attendance, agenda items with decisions and votes, declared interests and resolutions. */
meetingExtraRoutes.get('/:id/minutes-template', ...signedIn, staff('CHURCH_CLERK'), async (req, res) => {
  const id = String(req.params.id), brief = String(req.query.style ?? '') === 'brief';
  const m = await db.meeting.findUnique({ where: { id }, include: { committee: true, attendance: true, agendaItems: { orderBy: { createdAt: 'asc' } }, resolutions: { orderBy: { reference: 'asc' } } } });
  if (!m) throw new HttpError(404, 'Meeting not found');
  const itemIds: string[] = m.agendaItems.map((i: any) => i.id);
  const rec: any[] = itemIds.length ? await db.agendaRecusal.findMany({ where: { agendaItemId: { in: itemIds }, withdrawnAt: null } }) : [];
  const expected = await expectedFor(m.committee);
  const ids = [...new Set<string>([...expected, ...m.attendance.map((a: any) => a.userId as string), ...rec.map((r) => r.userId as string)])];
  const users: any[] = await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true } });
  const nm = new Map<string, string>(users.map((u) => [u.id, u.fullName]));
  const group = (s: string) => ids.filter((u) => (m.attendance.find((a: any) => a.userId === u)?.status ?? 'NONE') === s && !(s === 'NONE' && !expected.includes(u))).map((u) => nm.get(u) ?? 'Unknown');
  const present = group('PRESENT'), apology = group('APOLOGY'), absent = [...group('ABSENT'), ...group('NONE')];
  const when = m.startsAt.toLocaleString('en-GB', { timeZone: 'Africa/Nairobi', dateStyle: 'full', timeStyle: 'short' });
  const q: number | null = m.committee.quorum;
  const quorum = q ? `Quorum of ${q}: ${present.length >= q ? 'met' : 'not met'}` : 'Quorum: not set';
  const list = (a: string[]) => (a.length ? a.join(', ') : 'none');
  const L: string[] = [`MINUTES OF THE ${String(m.committee.name).toUpperCase()} MEETING`, m.title, `Date: ${when}`, `Venue: ${m.venue ?? '____'}`, 'Chair: ____        Minutes taken by: ____', ''];
  if (brief) {
    L.push(`Present (${present.length}): ${list(present)}`, `Apologies (${apology.length}): ${list(apology)}`, `Absent (${absent.length}): ${list(absent)}`, quorum, '', 'DECISIONS');
  } else {
    L.push('1. OPENING AND PRAYER', 'Opened at ____ with prayer by ____.', '', '2. ATTENDANCE',
      `Present (${present.length}): ${list(present)}`, `Absent with apology (${apology.length}): ${list(apology)}`, `Absent (${absent.length}): ${list(absent)}`, quorum, '',
      '3. MINUTES OF THE PREVIOUS MEETING', 'Read and confirmed. Proposed by ____  Seconded by ____', '', '4. MATTERS ARISING', '____', '', '5. AGENDA ITEMS');
  }
  m.agendaItems.forEach((i: any, n: number) => {
    const out = rec.filter((r) => r.agendaItemId === i.id).map((r) => `${nm.get(r.userId) ?? 'Unknown'}${r.note ? ` (${r.note})` : ''}`);
    const votes = i.boardDecision ? `For ${i.votesFor ?? '-'}, against ${i.votesAgainst ?? '-'}, abstained ${i.votesAbstain ?? '-'}` : '';
    if (brief) { L.push(`${n + 1}. ${i.title}: ${i.boardDecision ?? 'no decision recorded'}${votes ? ` (${votes})` : ''}${out.length ? `. Declared interest: ${out.join(', ')}` : ''}`); return; }
    L.push(`5.${n + 1} ${i.title}`);
    if (i.background) L.push(`Background: ${String(i.background).slice(0, 300)}`);
    if (out.length) L.push(`Declared interest: ${out.join(', ')}. They took no part in the vote.`);
    L.push('Discussion: ____', `Decision: ${i.boardDecision ?? '____'}`, ...(votes ? [`Votes: ${votes}`] : []), '');
  });
  if (!m.agendaItems.length) L.push('No agenda items.');
  L.push('', brief ? 'RESOLUTIONS' : '6. RESOLUTIONS');
  if (m.resolutions.length) for (const r of m.resolutions) L.push(`${r.reference}: ${r.text}. Owner: ${r.assignee ?? 'unassigned'}. Due: ${r.dueOn ? r.dueOn.toISOString().slice(0, 10) : 'not set'}`);
  else L.push('None recorded.');
  if (!brief) L.push('', '7. ANY OTHER BUSINESS', '____');
  L.push('', brief ? 'NEXT MEETING: ____' : '8. NEXT MEETING', ...(brief ? [] : ['____', '', '9. CLOSING', 'Closed at ____ with prayer by ____.']), '', 'Minutes taken by: ____     Chairperson: ____     Date: ____');
  res.json({ text: L.join('\n') });
});

meetingExtraRoutes.post('/:id/open', ...signedIn, staff('CHURCH_CLERK'), async (req, res) => {
  const id = String(req.params.id);
  const m = await db.meeting.findUnique({ where: { id } });
  if (!m) throw new HttpError(404, 'Meeting not found');
  if (m.status !== 'SCHEDULED') throw new HttpError(409, 'That step is not available for this meeting now');
  const rs: any[] = await db.meetingRsvp.findMany({ where: { meetingId: id } });
  await prisma.$transaction([
    db.meeting.update({ where: { id }, data: { status: 'IN_PROGRESS' } }),
    db.meetingAttendance.createMany({ data: rs.map((r) => ({ meetingId: id, userId: r.userId, status: r.status })), skipDuplicates: true }),
  ]);
  await audit(res.locals.user.id, 'MEETING_OPEN', 'Meeting', id);
  res.json({ ok: true });
});

meetingExtraRoutes.post('/:id/close', ...signedIn, staff('CHURCH_CLERK'), async (req, res) => {
  const id = String(req.params.id);
  const m = await db.meeting.findUnique({ where: { id }, include: { committee: true, attendance: true, agendaItems: true } });
  if (!m) throw new HttpError(404, 'Meeting not found');
  if (m.status !== 'IN_PROGRESS') throw new HttpError(409, 'That step is not available for this meeting now');
  if (!m.minutesText?.trim()) throw new HttpError(400, 'Save the minutes first');
  if (m.agendaItems.some((i: any) => i.status === 'SCHEDULED')) throw new HttpError(409, 'Decide or defer every agenda item first');
  const people = await expectedFor(m.committee);
  const rs: any[] = await db.meetingRsvp.findMany({ where: { meetingId: id } });
  const rows = people.filter((p) => !m.attendance.some((a: any) => a.userId === p))
    .map((p) => ({ meetingId: id, userId: p, status: rs.find((r) => r.userId === p)?.status ?? 'ABSENT' }));
  await prisma.$transaction([
    db.meetingAttendance.createMany({ data: rows, skipDuplicates: true }),
    db.meeting.update({ where: { id }, data: { status: 'CLOSED', closedAt: new Date() } }),
  ]);
  await audit(res.locals.user.id, 'MEETING_CLOSE', 'Meeting', id, { autoRegistered: rows.length });
  await endRoom(id).catch(() => {});
  res.json({ ok: true });
});