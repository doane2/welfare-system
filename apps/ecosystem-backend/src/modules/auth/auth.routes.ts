import { Router } from 'express';
import bcrypt from 'bcrypt';
import rateLimit from 'express-rate-limit';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { authenticate, sign } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';

export const authRoutes = Router();

authRoutes.post('/login', rateLimit({ windowMs: 15 * 60_000, limit: 20 }), async (req, res) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== 'string' || typeof password !== 'string') throw new HttpError(400, 'Email and password required');
  const user = await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
  if (user?.lockedUntil && user.lockedUntil > new Date()) throw new HttpError(429, 'Account locked. Try later');
  const ok = user?.passwordHash && user.status === 'ACTIVE' && (await bcrypt.compare(password, user.passwordHash));
  if (!user || !ok) {
    if (user) {
      const fails = user.failedLoginAttempts + 1;
      await prisma.user.update({
        where: { id: user.id },
        data: fails >= 5
          ? { failedLoginAttempts: 0, lockedUntil: new Date(Date.now() + 15 * 60_000) }
          : { failedLoginAttempts: fails },
      });
    }
    throw new HttpError(401, 'Wrong email or password');
  }
  await prisma.user.update({ where: { id: user.id }, data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() } });
  await audit(user.id, 'LOGIN', 'User', user.id);
  res.json({ token: sign(user.id, user.tokenVersion), mustChangePassword: user.mustChangePassword });
});

authRoutes.post('/change-password', authenticate, async (req, res) => {
  const { currentPassword, newPassword } = req.body ?? {};
  const user = res.locals.user;
  if (typeof newPassword !== 'string' || newPassword.length < 12 || newPassword === currentPassword)
    throw new HttpError(400, 'Use a new password of at least 12 characters');
  if (!(await bcrypt.compare(String(currentPassword), user.passwordHash))) throw new HttpError(400, 'Current password is wrong');
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await bcrypt.hash(newPassword, 12), mustChangePassword: false, tokenVersion: { increment: 1 } },
  });
  await audit(user.id, 'PASSWORD_CHANGE', 'User', user.id);
  res.json({ token: sign(updated.id, updated.tokenVersion) });
});

authRoutes.get('/me', authenticate, (_req, res) => {
  const u = res.locals.user;
  res.json({ fullName: u.fullName, mustChangePassword: u.mustChangePassword, roles: u.roles.map((r: { role: string }) => r.role) });
});