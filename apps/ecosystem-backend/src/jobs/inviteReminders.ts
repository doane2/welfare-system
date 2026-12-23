import { prisma } from '../lib/prisma';
import { issueInvite } from '../lib/invite';

const MAX_AUTO = 2;
const BATCH = 50;
const HOUR = 3_600_000;

/** An expired invitation link cannot be reused, so each reminder is a fresh link. At most two per member. */
export async function remindExpiredInvites() {
  const users = await prisma.user.findMany({
    where: { status: 'INVITED', memberId: { not: null }, inviteExpiry: { lt: new Date() }, member: { is: { status: 'ACTIVE' } } },
    select: { id: true, memberId: true, email: true, phone: true },
    take: 500,
  });
  let sent = 0, handled = 0;
  const stop = () => handled >= BATCH;
  for (const u of users) {
    if (stop()) break;
    const prior = await prisma.messageDelivery.count({ where: { kind: 'invite_reminder', relatedType: 'User', relatedId: u.id } });
    if (prior >= MAX_AUTO) continue;
    handled++;
    const r = await issueInvite(u.memberId!, 'system');
    const ok = r.state === 'sent';
    await prisma.messageDelivery.create({
      data: {
        memberId: u.memberId, phone: u.phone, email: u.email, kind: 'invite_reminder', subject: 'Invitation reminder',
        body: 'A fresh activation link was sent because the previous one expired', status: ok ? 'SENT' : 'FAILED', attempts: 1,
        error: ok ? null : (r.reason ?? r.state), relatedType: 'User', relatedId: u.id, sentAt: ok ? new Date() : null,
      },
    });
    if (ok) sent++;
  }
  return sent;
}

export function startInviteReminders() {
  if (process.env.ECO_INVITE_REMINDERS === 'off') return;
  const run = () => remindExpiredInvites()
    .then((n) => { if (n) console.log(`Invite reminders: ${n} fresh link(s) sent`); })
    .catch((e) => console.error('Invite reminders failed:', (e as Error).message));
  setTimeout(run, 60_000).unref();
  setInterval(run, 6 * HOUR).unref();
}

if (process.env.NODE_ENV !== 'test') startInviteReminders();