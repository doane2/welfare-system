import { Router } from 'express';
import bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { authenticate, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';

export const userRoutes = Router();
userRoutes.use(authenticate, requireRole('SYSTEM_ADMIN'));

const OFFICES = ['SYSTEM_ADMIN', 'CHURCH_ADMIN', 'CHURCH_CLERK', 'TREASURER'] as const;
const temporary = () => randomBytes(12).toString('base64url');

async function target(id: string, actorId: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id } });
  if (user.isPrimary || user.id === actorId) throw new HttpError(403, 'You cannot do that to this account');
  return user;
}

userRoutes.get('/', async (_req, res) => {
  res.json(await prisma.user.findMany({
    select: {
      id: true, fullName: true, email: true, status: true, isPrimary: true,
      roles: { where: { revokedAt: null }, select: { id: true, role: true } },
    },
    orderBy: { fullName: 'asc' },
  }));
});

userRoutes.get('/audit', async (_req, res) => {
  const logs = await prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 100 });
  const users = await prisma.user.findMany({ select: { id: true, fullName: true } });
  const names = new Map(users.map((u) => [u.id, u.fullName]));
  res.json(logs.map((l) => ({ id: l.id, at: l.createdAt, by: names.get(l.userId ?? '') ?? 'System', action: l.action, entity: l.entity })));
});

userRoutes.post('/', async (req, res) => {
  const { fullName, email, phone, role } = req.body ?? {};
  if (![fullName, email, phone].every((v) => typeof v === 'string' && v.trim()) || !OFFICES.includes(role))
    throw new HttpError(400, 'Name, email, phone and office are required');
  const address = email.trim().toLowerCase();
  const password = temporary();
  const passwordHash = await bcrypt.hash(password, 12);
  const isNew = await prisma.$transaction(async (db) => {
    let user = await db.user.findUnique({ where: { email: address } });
    const created = !user;
    user ??= await db.user.create({
      data: { fullName: fullName.trim(), email: address, phone: phone.trim(), passwordHash, status: 'ACTIVE' },
    });
    if (await db.roleAssignment.findFirst({ where: { userId: user.id, role, revokedAt: null } }))
      throw new HttpError(409, 'This person already holds that office');
    await db.roleAssignment.create({ data: { userId: user.id, role, assignedById: res.locals.user.id } });
    await audit(res.locals.user.id, 'OFFICE_ASSIGN', 'User', user.id, { role }, db);
    return created;
  });
  res.status(201).json({ temporaryPassword: isNew ? password : null });
});

userRoutes.post('/roles/:id/revoke', async (req, res) => {
  const reason = String(req.body?.reason ?? '').trim();
  if (!reason) throw new HttpError(400, 'A reason is required');
  const { count } = await prisma.roleAssignment.updateMany({
    where: { id: String(req.params.id), role: { in: [...OFFICES] }, revokedAt: null },
    data: { revokedAt: new Date(), revokeReason: reason },
  });
  if (!count) throw new HttpError(404, 'Office not found');
  await audit(res.locals.user.id, 'OFFICE_REVOKE', 'RoleAssignment', String(req.params.id), { reason });
  res.json({ ok: true });
});

userRoutes.post('/:id/status', async (req, res) => {
  const status = req.body?.status;
  if (status !== 'ACTIVE' && status !== 'SUSPENDED') throw new HttpError(400, 'Unknown status');
  const user = await target(String(req.params.id), res.locals.user.id);
  await prisma.user.update({ where: { id: user.id }, data: { status, tokenVersion: { increment: 1 } } });
  await audit(res.locals.user.id, `USER_${status}`, 'User', user.id);
  res.json({ ok: true });
});

userRoutes.post('/:id/reset', async (req, res) => {
  const user = await target(String(req.params.id), res.locals.user.id);
  const password = temporary();
  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordHash: await bcrypt.hash(password, 12), mustChangePassword: true,
      failedLoginAttempts: 0, lockedUntil: null, tokenVersion: { increment: 1 },
    },
  });
  await audit(res.locals.user.id, 'PASSWORD_RESET', 'User', user.id);
  res.json({ temporaryPassword: password });
});