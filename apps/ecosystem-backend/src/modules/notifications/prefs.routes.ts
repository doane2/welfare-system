import { Router } from 'express';
import { audit } from '../../lib/audit';
import { signedIn } from '../../lib/guards';
import { db, flag } from '../board/board.lib';

/** Each person chooses how the church reaches them. The portal inbox always stays on. */
export const prefRoutes = Router();
prefRoutes.use(...signedIn);

const maskPhone = (s?: string | null) => (s ? `${s.slice(0, 4)}${'*'.repeat(Math.max(0, s.length - 7))}${s.slice(-3)}` : null);
const maskEmail = (s?: string | null) => {
  if (!s || !s.includes('@')) return null;
  const [a, d] = s.split('@');
  return `${a.slice(0, 2)}${'*'.repeat(Math.max(1, a.length - 2))}@${d}`;
};

prefRoutes.get('/', async (_req, res) => {
  const uid = res.locals.user.id;
  const [p, u] = await Promise.all([
    db.notificationPreference.findUnique({ where: { userId: uid } }),
    db.user.findUnique({ where: { id: uid }, select: { email: true, phone: true } }),
  ]);
  res.json({ sms: p?.sms ?? true, email: p?.email ?? true, reminders: p?.reminders ?? true, phone: maskPhone(u?.phone), emailAddress: maskEmail(u?.email) });
});

prefRoutes.post('/', async (req, res) => {
  const uid = res.locals.user.id, b = req.body ?? {};
  const cur = await db.notificationPreference.findUnique({ where: { userId: uid } });
  const pick = (v: unknown, d: boolean) => (v === undefined ? d : flag(v));
  const data = { sms: pick(b.sms, cur?.sms ?? true), email: pick(b.email, cur?.email ?? true), reminders: pick(b.reminders, cur?.reminders ?? true) };
  await db.notificationPreference.upsert({ where: { userId: uid }, create: { userId: uid, ...data }, update: data });
  await audit(uid, 'notification.prefs.update', 'User', uid, data);
  res.json({ ok: true, ...data });
});