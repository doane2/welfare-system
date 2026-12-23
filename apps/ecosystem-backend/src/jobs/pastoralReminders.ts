import { prisma } from '../lib/prisma';
import { dateOnly, todayNairobi } from '../lib/guards';
import { messageMember } from '../services/messenger';
import { notify } from '../services/notify';

/** The day before a visit: remind the member and the carer once. The wording never says why. */
export async function pastoralReminders() {
  const tomorrow = new Date(+dateOnly(todayNairobi(), 'Today') + 864e5);
  const due = await prisma.pastoralCase.findMany({ where: { nextVisitOn: tomorrow, status: { in: ['OPEN', 'FOLLOW_UP'] } } });
  for (const c of due) {
    const key = `PV-${c.id}-${tomorrow.toISOString().slice(0, 10)}`;
    if ((await prisma.reminderLog.createMany({ data: [{ key }], skipDuplicates: true })).count !== 1) continue;
    if (c.basis !== 'URGENT_WELFARE') await messageMember(c.memberId, 'pastoral_reminder', {}, { text: 'Crater SDA: a church visit is planned for tomorrow. Open the portal to confirm or change it.', subject: 'Visit reminder' }).catch(() => null);
    const u = await prisma.user.findUnique({ where: { id: c.assignedToId } });
    if (u) await notify(u, 'Visit reminder', 'Crater SDA: you have a pastoral visit tomorrow.', undefined, { respectPrefs: true, reminder: true, userId: u.id }).catch(() => null);
  }
}