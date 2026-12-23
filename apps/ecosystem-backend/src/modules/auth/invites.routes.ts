import { Router } from 'express';
import bcrypt from 'bcrypt';
import rateLimit from 'express-rate-limit';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { sha } from '../../lib/invite';
import { HttpError } from '../../middleware/errorHandler';
import { cleanNewPassword } from './auth.validator';

export const inviteRoutes = Router();
const limit = rateLimit({ windowMs: 15 * 60_000, limit: 30 });
const maskEmail = (e?: string | null) => (e ? e.replace(/^(.).*(@.*)$/, '$1***$2') : null);

async function find(token: unknown) {
  const t = typeof token === 'string' ? token : '';
  if (t.length < 20 || t.length > 120) throw new HttpError(400, 'This link is not valid');
  const user = await prisma.user.findUnique({ where: { inviteTokenHash: sha(t) } });
  if (!user || user.status !== 'INVITED' || !user.inviteExpiry || user.inviteExpiry < new Date())
    throw new HttpError(410, 'This link has expired or was already used. Ask the Church Clerk to send a new invitation');
  return user;
}

inviteRoutes.get('/check', limit, async (req, res) => {
  const user = await find(req.query.token);
  res.json({ name: user.fullName.split(' ')[0], email: maskEmail(user.email) });
});

inviteRoutes.post('/activate', limit, async (req, res) => {
  const user = await find(req.body?.token);
  const password = cleanNewPassword(req.body?.newPassword);
  const { count } = await prisma.user.updateMany({
    where: { id: user.id, status: 'INVITED', inviteTokenHash: sha(String(req.body.token)) },
    data: {
      passwordHash: await bcrypt.hash(password, 12), status: 'ACTIVE', mustChangePassword: false,
      inviteTokenHash: null, inviteExpiry: null, failedLoginAttempts: 0, lockedUntil: null, tokenVersion: { increment: 1 },
    },
  });
  if (!count) throw new HttpError(410, 'This link was already used');
  await audit(user.id, 'ACCOUNT_ACTIVATED', 'User', user.id);
  res.json({ ok: true });
});