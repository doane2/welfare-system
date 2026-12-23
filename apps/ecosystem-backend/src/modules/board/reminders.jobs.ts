import { db, live, tellUsers, usersWithRole, OFFICE_LABEL } from './board.lib';
import { cutoff, nextBoardMeeting, remindMissing } from './agenda.flow';

const nairobiDay = (d: Date = new Date()) => d.toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' });
const nairobiHour = () => Number(new Date().toLocaleString('en-GB', { timeZone: 'Africa/Nairobi', hour: 'numeric', hourCycle: 'h23' }));
const gap = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5);
const nice = (s: string) => s.toLowerCase().replace(/_/g, ' ');

/** Records that a reminder was sent. Returns false when it was already sent, so no reminder goes out twice. */
async function claim(key: string) {
  try { await db.reminderLog.create({ data: { key } }); return true; } catch { return false; }
}
const leadersOf = async (departmentId: string): Promise<string[]> => {
  const rows: any[] = await db.roleAssignment.findMany({ where: { role: 'DEPARTMENT_LEADER', departmentId, ...live() }, select: { userId: true } });
  return [...new Set<string>(rows.map((r) => r.userId as string))];
};

/** Open resolutions: owner reminded 3 days before, on the due day, then weekly while overdue. The Clerk gets one digest. */
async function resolutionReminders(today: string) {
  const rows: any[] = await db.resolution.findMany({ where: { status: { in: ['OPEN', 'IN_PROGRESS'] }, dueOn: { not: null } } });
  const clerkLines: string[] = [];
  for (const r of rows) {
    const due = nairobiDay(r.dueOn), left = gap(today, due);
    let stage: string | null = null;
    if (left < 0) stage = `o${Math.floor(-left / 7)}`;
    else if (left === 0) stage = 'd0';
    else if (left <= 3) stage = 'd3';
    if (!stage || !(await claim(`res:${r.id}:${due}:${stage}`))) continue;
    const brief = String(r.text).slice(0, 80);
    const when = left < 0 ? `is overdue by ${-left} day(s)` : left === 0 ? 'is due today' : `is due in ${left} day(s) (${due})`;
    const dept = r.assignee ? await db.department.findFirst({ where: { name: { equals: r.assignee, mode: 'insensitive' } } }) : null;
    const owners = dept ? await leadersOf(dept.id) : [];
    if (owners.length) await tellUsers(owners, 'Resolution reminder', `Crater SDA: resolution ${r.reference} ${when}: "${brief}". Please update its progress in the portal.`, { reminder: true });
    if (left < 0 || !owners.length) clerkLines.push(`${r.reference} (${r.assignee ?? 'no owner'}) ${when}`);
  }
  if (clerkLines.length) {
    const clerks = await usersWithRole('CHURCH_CLERK');
    await tellUsers(clerks, 'Resolutions needing attention', `Crater SDA: ${clerkLines.length} resolution(s) need attention: ${clerkLines.join('; ')}`.slice(0, 480), { sms: false, reminder: true });
  }
}

const stageFor = (left: number): number | null => (left < 0 ? (left > -14 ? 0 : null) : left <= 7 ? 7 : left <= 30 ? 30 : left <= 60 ? 60 : null);
const endsText = (left: number, day: string) => (left < 0 ? `ended on ${day}` : left === 0 ? 'ends today' : `ends in ${left} day(s) (${day})`);

/** Office terms and committee seat terms: 60, 30 and 7 days before the end, and once after it has passed. */
async function termReminders(today: string) {
  const clerkLines: string[] = [];

  const offices: any[] = await db.churchOffice.findMany({ where: { revokedAt: null, endsAt: { not: null } } });
  if (offices.length) {
    const members: any[] = await db.member.findMany({ where: { id: { in: offices.map((o) => o.memberId) } }, select: { id: true, fullName: true, user: { select: { id: true } } } });
    const mm = new Map<string, any>(members.map((m) => [m.id, m]));
    for (const o of offices) {
      const day = nairobiDay(o.endsAt), left = gap(today, day), stage = stageFor(left);
      if (stage === null || !(await claim(`term:office:${o.id}:${day}:${stage}`))) continue;
      const m = mm.get(o.memberId), label = OFFICE_LABEL[o.office] ?? o.office;
      if (m?.user?.id) await tellUsers([m.user.id], 'Your term', `Crater SDA: your term as ${label} on the Church Board ${endsText(left, day)}. Please speak to the Church Clerk about renewal.`, { reminder: true });
      clerkLines.push(`${m?.fullName ?? 'Unknown'}, ${label}, ${endsText(left, day)}`);
    }
  }

  const seats: any[] = await db.roleAssignment.findMany({
    where: { role: 'COMMITTEE_MEMBER', revokedAt: null, endsAt: { not: null }, committeeId: { not: null } },
    include: { user: { select: { id: true, fullName: true } }, committee: { select: { name: true, departmentId: true } } },
  });
  for (const s of seats) {
    const day = nairobiDay(s.endsAt), left = gap(today, day), stage = stageFor(left);
    if (stage === null || !(await claim(`term:seat:${s.id}:${day}:${stage}`))) continue;
    const pos = nice(s.position ?? 'member');
    await tellUsers([s.user.id], 'Your term', `Crater SDA: your term as ${pos} of ${s.committee.name} ${endsText(left, day)}. Please speak to the Church Clerk or your department leader about renewal.`, { reminder: true });
    if (s.committee.departmentId) {
      const leaders = (await leadersOf(s.committee.departmentId)).filter((x) => x !== s.user.id);
      if (leaders.length) await tellUsers(leaders, 'Committee term', `Crater SDA: ${s.user.fullName}'s term as ${pos} of ${s.committee.name} ${endsText(left, day)}.`, { reminder: true });
    }
    clerkLines.push(`${s.user.fullName}, ${pos} of ${s.committee.name}, ${endsText(left, day)}`);
  }

  if (clerkLines.length) {
    const clerks = await usersWithRole('CHURCH_CLERK');
    await tellUsers(clerks, 'Terms due for renewal', `Crater SDA: ${clerkLines.length} term(s) need attention: ${clerkLines.join('; ')}`.slice(0, 480), { sms: false, reminder: true });
  }
}

/** Departments that have not submitted are reminded 3 days and 1 day before the deadline. */
async function agendaReminders(today: string) {
  const next = await nextBoardMeeting();
  if (!next) return;
  const left = gap(today, nairobiDay(cutoff(next.startsAt)));
  if (left < 0 || left > 3) return;
  if (await claim(`agenda:${next.id}:${left <= 1 ? 'd1' : 'd3'}`)) await remindMissing(next);
}

let doneDay = '';
let running = false;
async function tick() {
  if (running || nairobiHour() < 7) return;
  const today = nairobiDay();
  if (doneDay === today) return;
  running = true;
  try {
    let ok = true;
    await resolutionReminders(today).catch((e: any) => { ok = false; console.error('[resolution reminders]', e?.message); });
    await termReminders(today).catch((e: any) => { ok = false; console.error('[term reminders]', e?.message); });
    await agendaReminders(today).catch((e: any) => { ok = false; console.error('[agenda reminders]', e?.message); });
    if (ok) doneDay = today;
  } finally { running = false; }
}
setTimeout(tick, 20_000).unref();
setInterval(tick, 30 * 60_000).unref();