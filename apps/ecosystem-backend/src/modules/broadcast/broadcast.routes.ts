import { Router } from 'express';
import { randomUUID } from 'crypto';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { HttpError } from '../../middleware/errorHandler';
import { opt, signedIn, staff } from '../../lib/guards';
import { deliver } from '../../services/messenger';

export const broadcastRoutes = Router();
broadcastRoutes.use(...signedIn, staff('CHURCH_CLERK'));

/** SMS to members in their own language (English or Swahili). Members who opted out of notices are skipped and recorded as skipped. */
broadcastRoutes.post('/', async (req, res) => {
  const textEn = opt(req.body?.textEn, 320), textSw = opt(req.body?.textSw, 320);
  if (!textEn && !textSw) throw new HttpError(400, 'Write the message in English, Swahili or both');
  const cellId = req.body?.audience === 'CELL' ? String(req.body?.cellId ?? '') : '';
  if (req.body?.audience === 'CELL' && !cellId) throw new HttpError(400, 'Choose a prayer cell');
  const members = await prisma.member.findMany({
    where: { status: 'ACTIVE', phone: { not: null }, ...(cellId ? { cells: { some: { cellId, leftAt: null } } } : {}) },
    select: { id: true, phone: true, language: true }, take: 2000,
  });
  if (!members.length) throw new HttpError(409, 'No members with a phone number in that audience');
  const notices = await prisma.consentRecord.findMany({ where: { purpose: 'NOTICES', memberId: { in: members.map((m) => m.id) } }, orderBy: { createdAt: 'desc' }, select: { memberId: true, granted: true } });
  const latest = new Map<string, boolean>();
  for (const n of notices) if (!latest.has(n.memberId)) latest.set(n.memberId, n.granted);
  const batch = randomUUID();
  await prisma.messageDelivery.createMany({
    data: members.map((m) => {
      const lang = m.language === 'sw' ? 'sw' : 'en';
      const body = (lang === 'sw' ? textSw ?? textEn : textEn ?? textSw) as string;
      const optedOut = latest.get(m.id) === false;
      return { memberId: m.id, phone: m.phone, email: null, kind: 'broadcast', subject: 'Crater SDA', body, language: lang, relatedType: 'Broadcast', relatedId: batch, status: optedOut ? 'SKIPPED' : 'PENDING', error: optedOut ? 'Member opted out of notices' : null };
    }),
  });
  await audit(res.locals.user.id, 'BROADCAST_SEND', 'Broadcast', batch, { audience: cellId ? 'CELL' : 'ALL', recipients: members.length });
  (async () => {
    const pending = await prisma.messageDelivery.findMany({ where: { relatedId: batch, status: 'PENDING' }, select: { id: true } });
    for (const p of pending) await deliver(p.id);
  })().catch((e) => console.error('[broadcast]', e.message));
  res.status(202).json({ batch, recipients: members.length, skipped: members.filter((m) => latest.get(m.id) === false).length });
});

broadcastRoutes.get('/history', async (_req, res) => {
  const rows = await prisma.messageDelivery.findMany({ where: { kind: 'broadcast' }, orderBy: { createdAt: 'desc' }, take: 5000, select: { relatedId: true, status: true, createdAt: true, body: true } });
  const by = new Map<string, any>();
  for (const r of rows) {
    const b = by.get(r.relatedId!) ?? { batch: r.relatedId, at: r.createdAt, sample: r.body.slice(0, 80), SENT: 0, FAILED: 0, SKIPPED: 0, PENDING: 0 };
    b[r.status] += 1;
    by.set(r.relatedId!, b);
  }
  res.json([...by.values()].slice(0, 20));
});

broadcastRoutes.get('/summary', async (_req, res) => {
  const since = new Date(Date.now() - 30 * 864e5);
  const g = await prisma.messageDelivery.groupBy({ by: ['status'], where: { createdAt: { gte: since } }, _count: true });
  const k = await prisma.messageDelivery.groupBy({ by: ['kind'], where: { createdAt: { gte: since } }, _count: true });
  res.json({ byStatus: g.map((x) => ({ label: x.status.toLowerCase(), value: x._count })), byKind: k.map((x) => ({ label: x.kind.replace(/_/g, ' '), value: x._count })) });
});
