import { prisma } from '../lib/prisma';
import { dateOnly, todayNairobi } from '../lib/guards';
import { deliver, messageMember } from '../services/messenger';
import { niceDay } from '../services/messages';
import { pastoralReminders } from './pastoralReminders';

/** Hourly: remind members about duties in the next two days, and retry messages that failed. Both are safe to repeat. */
export async function runRecommendedJobs() {
  const today = dateOnly(todayNairobi(), 'Today'), until = new Date(+today + 2 * 864e5);
  const due = await prisma.dutyAssignment.findMany({
    where: { status: { in: ['ASSIGNED', 'CONFIRMED'] }, remindedAt: null, service: { status: 'PUBLISHED', serviceDate: { gte: today, lte: until } } },
    include: { service: true, dutyType: true }, take: 200,
  });
  for (const a of due) {
    await messageMember(a.memberId, 'duty_reminder', { duty: a.dutyType.name, date: niceDay(a.service.serviceDate) }, { related: ['DutyReminder', a.id], once: true });
    await prisma.dutyAssignment.update({ where: { id: a.id }, data: { remindedAt: new Date() } });
  }
  await pastoralReminders();
  const failed = await prisma.messageDelivery.findMany({ where: { status: 'FAILED', attempts: { lt: 3 }, createdAt: { gte: new Date(Date.now() - 3 * 864e5) } }, take: 100 });
  for (const f of failed) await deliver(f.id);
}

export function startRecommendedJobs() {
  if (process.env.ECO_JOBS === 'off') return;
  const run = () => runRecommendedJobs().catch((e) => console.error('[recommended jobs]', e.message));
  setTimeout(run, 60_000).unref();
  setInterval(run, 60 * 60_000).unref();
}
