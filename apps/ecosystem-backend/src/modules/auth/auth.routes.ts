import { Router } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { createHmac, randomBytes, randomInt } from 'crypto';
import rateLimit from 'express-rate-limit';
import type { Response } from 'express';
import { env } from '../../config/env';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { clearSession, setSession } from '../../lib/cookies';
import { authenticate, sign } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';
import { notify } from '../../services/notify';
import { otpMessage } from '../../services/otpMessage';
import { cleanEmail, cleanLoginPassword, cleanNewPassword } from './auth.validator';
import type { User } from '../../generated/prisma';

export const authRoutes = Router();
const limit = rateLimit({ windowMs: 15 * 60_000, limit: 30 });
const resendLimit = rateLimit({ windowMs: 15 * 60_000, limit: 8 });
const DUMMY = bcrypt.hashSync(randomBytes(8).toString('hex'), 10);
const OFFICIAL = ['SYSTEM_ADMIN', 'CHURCH_ADMIN', 'CHURCH_CLERK', 'TREASURER', 'CELL_LEADER', 'CELL_SECRETARY'] as const;

const hash = (purpose: string, code: string) => createHmac('sha256', env.jwtSecret).update(`${purpose}:${code}`).digest('hex');
const byEmail = (v: unknown) => prisma.user.findUnique({ where: { email: cleanEmail(v) } });
const maskEmail = (e?: string | null) => (e ? e.replace(/^(.).*(@.*)$/, '$1***$2') : null);
const maskPhone = (p?: string | null) => (p ? `${p.slice(0, 4)}****${p.slice(-2)}` : null);

// A short-lived proof that the password step passed, so the browser never keeps the password for the code step.
const challengeFor = (id: string) => jwt.sign({ uid: id }, env.jwtSecret, { audience: 'eco-otp', expiresIn: '10m', algorithm: 'HS256' });
async function fromChallenge(token: unknown) {
  try {
    const c = jwt.verify(String(token ?? ''), env.jwtSecret, { audience: 'eco-otp', algorithms: ['HS256'] }) as { uid: string };
    const user = await prisma.user.findUnique({ where: { id: c.uid } });
    if (user && user.status === 'ACTIVE') return user;
  } catch { /* fall through */ }
  throw new HttpError(401, 'Your sign-in session expired. Please start again');
}

async function sendCode(user: User, purpose: 'login' | 'reset') {
  // one code a minute
  if (user.otpHash && user.otpExpiry && user.otpExpiry.getTime() - Date.now() > 9 * 60_000) return { cooldown: true, via: [] as string[] };
  const code = String(randomInt(1_000_000)).padStart(6, '0');
  await prisma.user.update({
    where: { id: user.id },
    data: { otpHash: hash(purpose, code), otpExpiry: new Date(Date.now() + 10 * 60_000), otpAttempts: 0 },
  });
  const msg = otpMessage(user.fullName.split(' ')[0], code, purpose);
  try {
    const sent = await notify(user, msg.subject, msg.text, msg.html);
    if (!sent.reached && env.isProd) throw new Error('No real delivery channel reached the user');
    const via: string[] = [];
    if (sent.email) via.push('email');
    if (sent.sms && !sent.smsSandbox) via.push('SMS');
    return { cooldown: false, via };
  } catch (e) {
    await prisma.user.update({ where: { id: user.id }, data: { otpHash: null, otpExpiry: null } });
    console.error('Code delivery failed:', (e as Error).message);
    throw new HttpError(503, 'We could not send your code. Please try again shortly');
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
  const pw = cleanLoginPassword(password);
  if (!user) await bcrypt.compare(pw, DUMMY); // equalise timing
  const ok = user?.passwordHash && user.status === 'ACTIVE' && (await bcrypt.compare(pw, user.passwordHash));
  if (!user || !ok) {
    if (user) {
      const fails = user.failedLoginAttempts + 1;
      await prisma.user.update({
        where: { id: user.id },
        data: fails >= 5
          ? { failedLoginAttempts: 0, lockedUntil: new Date(Date.now() + 15 * 60_000) }
          : { failedLoginAttempts: fails },
      });
      if (fails >= 5) await audit(user.id, 'ACCOUNT_LOCKED', 'User', user.id);
    }
    throw new HttpError(401, 'Wrong email or password');
  }
  return user;
}

async function signIn(user: User, res: Response) {
  await prisma.user.update({ where: { id: user.id }, data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() } });
  await audit(user.id, 'LOGIN', 'User', user.id);
  setSession(res, sign(user.id, user.tokenVersion));
  return { ok: true, mustChangePassword: user.mustChangePassword };
}

const sentTo = (u: User) => ({ email: maskEmail(u.email), phone: maskPhone(u.phone) });

authRoutes.post('/login', limit, async (req, res) => {
  const user = await checkPassword(req.body?.email, req.body?.password);
  const official = await prisma.roleAssignment.findFirst({
    where: {
      userId: user.id, revokedAt: null, role: { in: [...OFFICIAL] },
      OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }],
    },
  });
  const pastoral = !official && user.memberId ? await prisma.churchOffice.findFirst({ where: { memberId: user.memberId, office: { in: ['PASTOR', 'ELDER'] }, revokedAt: null } }) : null;
  if (!official && !pastoral) return void res.json(await signIn(user, res));
  const sent = await sendCode(user, 'login');
  res.json({ codeRequired: true, challenge: challengeFor(user.id), ...sent, sentTo: sentTo(user), devConsole: !env.isProd && !sent.via.length && !sent.cooldown });
});

authRoutes.post('/verify-code', limit, async (req, res) => {
  const user = await fromChallenge(req.body?.challenge);
  await useCode(user, 'login', req.body?.code);
  res.json(await signIn(user, res));
});

authRoutes.post('/resend-code', resendLimit, async (req, res) => {
  const user = await fromChallenge(req.body?.challenge);
  const sent = await sendCode(user, 'login');
  if (sent.cooldown) throw new HttpError(429, 'Please wait a minute before asking for another code');
  res.json({ ...sent, sentTo: sentTo(user), devConsole: !env.isProd && !sent.via.length });
});

authRoutes.post('/logout', (_req, res) => {
  clearSession(res);
  res.json({ ok: true });
});

authRoutes.post('/logout-all', authenticate, async (_req, res) => {
  const user = res.locals.user;
  await prisma.user.update({ where: { id: user.id }, data: { tokenVersion: { increment: 1 } } });
  await audit(user.id, 'LOGOUT_ALL', 'User', user.id);
  clearSession(res);
  res.json({ ok: true });
});

authRoutes.post('/forgot', limit, async (req, res) => {
  const user = await byEmail(req.body?.email);
  // Not awaited, so the reply does not reveal whether the account exists.
  if (user?.status === 'ACTIVE') sendCode(user, 'reset').catch((e) => console.error(e.message));
  res.json({ ok: true });
});

authRoutes.post('/reset', limit, async (req, res) => {
  const { email, code, newPassword } = req.body ?? {};
  cleanNewPassword(newPassword);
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
  cleanNewPassword(newPassword);
  if (newPassword === currentPassword) throw new HttpError(400, 'Choose a password different from your current one');
  if (!(await bcrypt.compare(String(currentPassword), user.passwordHash))) throw new HttpError(400, 'Current password is wrong');
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await bcrypt.hash(newPassword, 12), mustChangePassword: false, tokenVersion: { increment: 1 } },
  });
  await audit(user.id, 'PASSWORD_CHANGE', 'User', user.id);
  setSession(res, sign(updated.id, updated.tokenVersion));
  res.json({ ok: true });
});

authRoutes.get('/me', authenticate, (_req, res) => {
  const u = res.locals.user;
  res.json({
    fullName: u.fullName, email: u.email, isPrimary: u.isPrimary, mustChangePassword: u.mustChangePassword,
    roles: u.roles.map((r: { role: string }) => r.role),
  });
});