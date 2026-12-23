import { prisma } from '../lib/prisma';
import { canMessage } from '../lib/consent';
import { notify } from './notify';
import { t, type Lang } from './messages';

/** Personal notices that follow the member's notification settings. Receipts, privacy and transfer updates, broadcasts and business-meeting notices are always sent. */
const RESPECT = new Set(['duty_assigned', 'duty_reminder', 'birthday', 'baptism_anniv', 'membership_anniv']);

/** Sends one stored message and records the outcome. Failed ones are retried by the reminder job. */
export async function deliver(id: string) {
  const d = await prisma.messageDelivery.findUnique({ where: { id } });
  if (!d || d.status === 'SENT' || d.status === 'SKIPPED') return;
  try {
    const r = await notify({ email: d.email, phone: d.phone }, d.subject, d.body, undefined, RESPECT.has(d.kind) ? { respectPrefs: true, memberId: d.memberId ?? undefined } : {});
    await prisma.messageDelivery.update({ where: { id }, data: r.skipped
      ? { status: 'SKIPPED', attempts: { increment: 1 }, error: 'Member turned off these notices' }
      : { status: 'SENT', sentAt: new Date(), attempts: { increment: 1 }, error: null } });
  } catch (e) {
    await prisma.messageDelivery.update({ where: { id }, data: { status: 'FAILED', attempts: { increment: 1 }, error: String((e as Error).message).slice(0, 300) } });
  }
}

type Opts = { essential?: boolean; text?: string; subject?: string; related?: [string, string]; once?: boolean };
export async function messageMember(memberId: string, kind: string, vars: Record<string, string | number> = {}, o: Opts = {}) {
  const m = await prisma.member.findUnique({ where: { id: memberId } });
  if (!m) return null;
  if (o.once && o.related && await prisma.messageDelivery.findFirst({ where: { kind, relatedType: o.related[0], relatedId: o.related[1], status: { in: ['SENT', 'PENDING'] } } })) return null;
  const lang: Lang = m.language === 'sw' ? 'sw' : 'en';
  const base = { memberId: m.id, kind, subject: o.subject ?? 'Crater SDA', body: o.text ?? t(lang, kind, vars), language: lang, relatedType: o.related?.[0], relatedId: o.related?.[1] };
  const phone = m.phone, email = m.smsOnly ? null : m.email;
  if (!phone && !email) return prisma.messageDelivery.create({ data: { ...base, status: 'SKIPPED', error: 'No phone or email on record' } });
  if (!o.essential && !(await canMessage(m.id))) return prisma.messageDelivery.create({ data: { ...base, status: 'SKIPPED', error: 'Member opted out of notices' } });
  const d = await prisma.messageDelivery.create({ data: { ...base, phone, email } });
  await deliver(d.id);
  return d;
}
