import { Router } from 'express';
import bcrypt from 'bcrypt';
import { createHmac, randomInt } from 'crypto';
import rateLimit from 'express-rate-limit';
import { env } from '../../config/env';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { authenticate, sign } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';
import { notify } from '../../services/notify';
import type { User } from '../../generated/prisma';

export const authRoutes = Router();
const limit = rateLimit({ windowMs: 15 * 60_000, limit: 30 });
const hash = (purpose: string, code: string) => createHmac('sha256', env.jwtSecret).update(`${purpose}:${code}`).digest('hex');
const byEmail = (v: unknown) => prisma.user.findUnique({ where: { email: String(v ?? '').trim().toLowerCase() } });

async function sendCode(user: User, purpose: 'login' | 'reset') {
  // one code a minute
  if (user.otpHash && user.otpExpiry && user.otpExpiry.getTime() - Date.now() > 9 * 60_000) return;
  const code = String(randomInt(1_000_000)).padStart(6, '0');
  await prisma.user.update({
    where: { id: user.id },
    data: { otpHash: hash(purpose, code), otpExpiry: new Date(Date.now() + 10 * 60_000), otpAttempts: 0 },
  });
  try {
    await notify(user, 'Your Crater SDA code', `Your Crater SDA ${purpose} code is ${code}. It expires in 10 minutes.`);
  } catch (e) {
    await prisma.user.update({ where: { id: user.id }, data: { otpHash: null, otpExpiry: null } });
    throw e;
  }
}

async function useCode(user: User, purpose: 'login' | 'reset', code: unknown) {
  const { count } = await prisma.user.updateMany({
    where: { id: user.id, otpAttempts: { lt: 5 }, otpExpiry: { gt: new Date() } },
    data: { otpAttempts: { increment: 1 } },
  });
  const used = count && (await prisma.user.updateMany({
    where: { id: user.id, otpHash: hash(purpose, String(code ?? '').trim()) },
    data: { otpHash: null, otpExpiry: null },
  })).count;
  if (!used) throw new HttpError(401, 'Wrong or expired code');
}

async function checkPassword(email: unknown, password: unknown) {
  const user = await byEmail(email);
  if (user?.lockedUntil && user.lockedUntil > new Date()) throw new HttpError(429, 'Account locked. Try later');
  const ok = user?.passwordHash && user.status === 'ACTIVE' && (await bcrypt.compare(String(password ?? ''), user.passwordHash));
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
  return user;
}

async function signIn(user: User) {
  await prisma.user.update({ where: { id: user.id }, data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() } });
  await audit(user.id, 'LOGIN', 'User', user.id);
  return { token: sign(user.id, user.tokenVersion), mustChangePassword: user.mustChangePassword };
}

authRoutes.post('/login', limit, async (req, res) => {
  const user = await checkPassword(req.body?.email, req.body?.password);
  const official = await prisma.roleAssignment.findFirst({
    where: {
      userId: user.id, revokedAt: null, role: { in: ['SYSTEM_ADMIN', 'CHURCH_ADMIN', 'CHURCH_CLERK', 'TREASURER'] },
      OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }],
    },
  });
  if (!official) return void res.json(await signIn(user));
  await sendCode(user, 'login');
  res.json({ codeRequired: true });
});

authRoutes.post('/verify-code', limit, async (req, res) => {
  const user = await checkPassword(req.body?.email, req.body?.password);
  await useCode(user, 'login', req.body?.code);
  res.json(await signIn(user));
});

authRoutes.post('/forgot', limit, async (req, res) => {
  const user = await byEmail(req.body?.email);
  // Not awaited, so the reply does not reveal whether the account exists.
  if (user?.status === 'ACTIVE') sendCode(user, 'reset').catch((e) => console.error(e.message));
  res.json({ ok: true });
});

authRoutes.post('/reset', limit, async (req, res) => {
  const { email, code, newPassword } = req.body ?? {};
  if (typeof newPassword !== 'string' || newPassword.length < 12) throw new HttpError(400, 'Use at least 12 characters');
  const user = await byEmail(email);
  if (!user || user.status !== 'ACTIVE') throw new HttpError(401, 'Wrong or expired code');
  await useCode(user, 'reset', code);
  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordHash: await bcrypt.hash(newPassword, 12), mustChangePassword: false,
      failedLoginAttempts: 0, lockedUntil: null, tokenVersion: { increment: 1 },
    },
  });
  await audit(user.id, 'PASSWORD_RESET_SELF', 'User', user.id);
  res.json({ ok: true });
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