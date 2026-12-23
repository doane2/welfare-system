import { prisma } from '../lib/prisma';
import { notify } from '../services/notify';
import { tell } from '../modules/meetings/meetings.routes';

// The Sequence table records what was already sent, so restarts do not send twice.
const first = async (key: string) => (await prisma.sequence.createMany({ data: [{ key, value: 1 }], skipDuplicates: true })).count === 1;

async function sweep() {
  const now = new Date(), soon = new Date(now.getTime() + 24 * 3600_000);
  const meetings = await prisma.meeting.findMany({ where: { status: 'SCHEDULED', startsAt: { gt: now, lte: soon } }, include: { committee: true } });
  for (const m of meetings) if (await first(`REM-M-${m.id}-${m.startsAt.getTime()}`)) await tell(m, 'reminder');
  await eventReminders(now, soon);
  const tasks = await prisma.task.findMany({ where: { completedAt: null, dueAt: { gt: now, lte: soon } } });
  for (const t of tasks) {
    if (!(await first(`REM-T-${t.id}`))) continue;
    const u = await prisma.user.findUnique({ where: { id: t.assigneeId } });
    if (!u) continue;
    const body = `Crater SDA: task "${t.title}" is due within 24 hours.`;
    await prisma.notification.create({ data: { userId: u.id, title: 'Task due', body, status: 'SENT', sentAt: now } });
    await notify(u, 'Task due', body, undefined, { respectPrefs: true, reminder: true, userId: u.id }).catch((e) => console.error(e.message));
  }
}

async function eventReminders(now: Date, soon: Date) {
  const events = await prisma.event.findMany({ where: { cancelledAt: null, startsAt: { gt: now, lte: soon } } });
  for (const e of events) {
    const regs = await prisma.eventRegistration.findMany({ where: { eventId: e.id } });
    const kids = await prisma.eventChild.findMany({ where: { eventId: e.id } });
    for (const id of new Set([...regs.map((r) => r.userId), ...kids.map((k) => k.parentUserId)])) {
      if (!(await first(`REM-E-${e.id}-${id}`))) continue;
      const u = await prisma.user.findUnique({ where: { id } });
      if (!u) continue;
      const at = e.startsAt.toLocaleString('en-GB', { timeZone: 'Africa/Nairobi', dateStyle: 'medium', timeStyle: 'short' });
      const body = `Crater SDA reminder: ${e.title} on ${at}.`;
      await prisma.notification.create({ data: { userId: id, title: 'Event reminder', body, status: 'SENT', sentAt: now } });
      await notify(u, 'Event reminder', body, undefined, { respectPrefs: true, reminder: true, userId: id }).catch((x) => console.error(x.message));
    }
  }
}

export function startReminders() {
  const run = () => sweep().catch((e) => console.error('Reminders failed:', e.message));
  run();
  setInterval(run, 15 * 60_000).unref();
}