import { randomBytes } from 'crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { tellClerks } from '../../lib/inbox';
import { authenticate, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';
import { registerMember } from './register';

const KEY = 'JOIN_TOKEN';
const current = async () => (await prisma.setting.findUnique({ where: { key: KEY } }))?.value ?? '';
async function check(token: unknown) {
  const t = await current();
  if (!t || token !== t) throw new HttpError(404, 'This registration link is not active. Ask the Church Clerk for a new one');
}

export const publicRegistration = Router();
publicRegistration.get('/', rateLimit({ windowMs: 15 * 60_000, limit: 200 }), async (req, res) => {
  await check(req.query.t);
  res.json({ cells: await prisma.prayerCell.findMany({ where: { status: 'ACTIVE' }, orderBy: { name: 'asc' }, select: { id: true, name: true } }) });
});
publicRegistration.post('/', rateLimit({ windowMs: 60 * 60_000, limit: 40 }), async (req, res) => {
  const b = req.body ?? {};
  await check(b.t);
  if (b.website) return void res.json({ ok: true }); // hidden field that only bots fill in
  if (b.dateOfBirth && Date.now() - +new Date(b.dateOfBirth) < 18 * 365.25 * 864e5) throw new HttpError(400, 'Children are registered by a parent through the Church Clerk or cell leader');
  const m = await registerMember(b, { status: 'PENDING', by: null, cellId: String(b.cellId ?? '') || null });
  await tellClerks('New self-registration', `${m.fullName} is waiting for verification.`);
  res.status(201).json({ ok: true });
});

export const registrationAdmin = Router();
registrationAdmin.use(authenticate, requireRole('CHURCH_CLERK'));
registrationAdmin.get('/', async (_req, res) => { res.json({ token: await current() }); });
registrationAdmin.post('/', async (req, res) => {
  const by = res.locals.user.id, token = req.body?.action === 'new' ? randomBytes(24).toString('base64url') : '';
  await prisma.setting.upsert({ where: { key: KEY }, create: { key: KEY, value: token, updatedById: by }, update: { value: token, updatedById: by } });
  await audit(by, token ? 'JOIN_LINK_NEW' : 'JOIN_LINK_OFF', 'Setting', KEY);
  res.json({ token });
});