import { Router } from 'express';
import bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { env } from '../../config/env';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { OFFICES, ROLE_LIMIT, activeWhere, canManage, grantable, isOffice, seatsUsed } from '../../lib/roleLimits';
import { authenticate, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';
import { notify } from '../../services/notify';
import { cleanEmail } from '../auth/auth.validator';

export const userRoutes = Router();
userRoutes.use(authenticate, requireRole('SYSTEM_ADMIN', 'CHURCH_ADMIN', 'CHURCH_CLERK'));
const isSys = (u: any) => u.roles.some((r: { role: string }) => r.role === 'SYSTEM_ADMIN');
const systemAccounts = () => ({ OR: [{ isPrimary: true }, { roles: { some: { role: 'SYSTEM_ADMIN' as const, ...activeWhere() } } }] });
const isSystemAccount = async (id: string) => !!(await prisma.user.findFirst({ where: { AND: [{ id }, systemAccounts()] }, select: { id: true } }));

const temporary = () => randomBytes(12).toString('base64url');
const nice = (s: string) => { const t = s.toLowerCase().replace(/_/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1); };
const maskPhone = (p?: string | null) => (p ? `${p.slice(0, 4)}****${p.slice(-2)}` : null);
const PHONE = /^(\+?254|0)?[17]\d{8}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function manageable(id: string, actor: any) {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id },
    include: { roles: { where: { role: { in: [...OFFICES] }, ...activeWhere() } } },
  });
  if (!isSys(actor) && await isSystemAccount(user.id)) throw new HttpError(404, 'Account not found');
  if (user.id === actor.id || !canManage(actor, user)) throw new HttpError(403, 'You cannot do that to this account');
  return user;
}

userRoutes.get('/meta', async (_req, res) => {
  const actor = res.locals.user;
  const seats = await Promise.all(OFFICES.filter((r) => isSys(actor) || r !== 'SYSTEM_ADMIN').map(async (role) => ({ role, used: await seatsUsed(role), max: ROLE_LIMIT })));
  res.json({ isPrimary: actor.isPrimary, grantable: grantable(actor), seats });
});

userRoutes.get('/', async (_req, res) => {
  const actor = res.locals.user;
  const rows = await prisma.user.findMany({
    where: { OR: [{ isPrimary: true }, { roles: { some: { role: { in: [...OFFICES] }, ...activeWhere() } } }], ...(isSys(actor) ? {} : { NOT: systemAccounts() }) },
    select: {
      id: true, fullName: true, email: true, phone: true, status: true, isPrimary: true, lastLoginAt: true, mustChangePassword: true,
      roles: { where: { role: { in: [...OFFICES] }, ...activeWhere() }, select: { id: true, role: true, startsAt: true } },
    },
    orderBy: { fullName: 'asc' },
  });
  res.json(rows.map((u) => ({
    ...u, phone: maskPhone(u.phone), self: u.id === actor.id, manageable: u.id !== actor.id && canManage(actor, u),
  })));
});

userRoutes.get('/audit', async (_req, res) => {
  const actor = res.locals.user;
  const isSystem = actor.roles.some((r: { role: string }) => r.role === 'SYSTEM_ADMIN');
  const logs = await prisma.auditLog.findMany({
    where: isSystem ? {} : { entity: { in: ['User', 'RoleAssignment'] } },
    orderBy: { createdAt: 'desc' }, take: 100,
  });
  const users = await prisma.user.findMany({ select: { id: true, fullName: true } });
  const names = new Map(users.map((u) => [u.id, u.fullName]));
  const hidden = new Set(isSystem ? [] : (await prisma.user.findMany({ where: systemAccounts(), select: { id: true } })).map((u) => u.id));
  const hiddenRoles = new Set(isSystem ? [] : (await prisma.roleAssignment.findMany({ where: { OR: [{ role: 'SYSTEM_ADMIN' }, { userId: { in: [...hidden] } }] }, select: { id: true } })).map((r) => r.id));
  res.json(logs.filter((l) => !hidden.has(l.userId ?? '') && !hidden.has(l.entityId ?? '') && !hiddenRoles.has(l.entityId ?? '')).map((l) => ({ id: l.id, at: l.createdAt, by: names.get(l.userId ?? '') ?? 'System', action: l.action, entity: l.entity })));
});

userRoutes.post('/', async (req, res) => {
  const actor = res.locals.user;
  const { fullName, email, phone, role } = req.body ?? {};
  if (![fullName, email, phone].every((v) => typeof v === 'string' && v.trim()) || !isOffice(role))
    throw new HttpError(400, 'Name, email, phone and office are required');
  if (!EMAIL.test(email.trim())) throw new HttpError(400, 'Enter a valid email address');
  if (!PHONE.test(phone.replace(/\s/g, ''))) throw new HttpError(400, 'Enter a valid Kenyan phone number');
  if (!grantable(actor).includes(role)) throw new HttpError(403, 'You cannot appoint that office');

  const address = cleanEmail(email);
  const password = temporary();
  const passwordHash = await bcrypt.hash(password, 12);

  const { user, created } = await prisma.$transaction(async (db) => {
    if ((await seatsUsed(role, db)) >= ROLE_LIMIT) throw new HttpError(409, `${nice(role)} already has ${ROLE_LIMIT} active holders`);
    let existing = await db.user.findUnique({ where: { email: address } });
    const isNew = !existing;
    if (existing && !isSys(actor) && await db.roleAssignment.findFirst({ where: { userId: existing.id, role: 'SYSTEM_ADMIN', ...activeWhere() } })) throw new HttpError(409, 'That account cannot be given an office');
    if (existing && (existing.isPrimary || existing.status !== 'ACTIVE')) throw new HttpError(409, 'That account cannot be given an office');
    existing ??= await db.user.create({
      data: { fullName: fullName.trim(), email: address, phone: phone.trim(), passwordHash, status: 'ACTIVE', mustChangePassword: true },
    });
    if (await db.roleAssignment.findFirst({ where: { userId: existing.id, role, ...activeWhere() } }))
      throw new HttpError(409, 'This person already holds that office');
    await db.roleAssignment.create({ data: { userId: existing.id, role, assignedById: actor.id } });
    await audit(actor.id, 'OFFICE_ASSIGN', 'User', existing.id, { role }, db);
    return { user: existing, created: isNew };
  });

  const first = user.fullName.split(' ')[0];
  const link = `${env.origin}/login`;
  const text = created
    ? `Hello ${first}, you have been appointed ${nice(role)} on the Crater SDA Church portal. Sign in at ${link} with your email and this temporary password: ${password}. You will then choose your own password and enter a code we send you. Never share these.`
    : `Hello ${first}, you have also been appointed ${nice(role)} on the Crater SDA Church portal. Sign in at ${link}.`;
  let delivered = false;
  try { delivered = (await notify(user, 'Your Crater SDA Church portal account', text)).reached; } catch (e) { console.error('Invite delivery failed:', (e as Error).message); }
  res.status(201).json({ created, delivered, temporaryPassword: created && !delivered ? password : null });
});

userRoutes.post('/roles/:id/revoke', async (req, res) => {
  const actor = res.locals.user;
  const reason = String(req.body?.reason ?? '').trim();
  if (!reason) throw new HttpError(400, 'A reason is required');
  const a = await prisma.roleAssignment.findUnique({ where: { id: String(req.params.id) }, include: { user: { select: { isPrimary: true } } } });
  if (!a || a.revokedAt || !isOffice(a.role)) throw new HttpError(404, 'Office not found');
  if (a.user.isPrimary || a.userId === actor.id) throw new HttpError(403, 'You cannot do that to this account');
  if (!isSys(actor) && await isSystemAccount(a.userId)) throw new HttpError(404, 'Office not found');
  if (!actor.isPrimary && !grantable(actor).includes(a.role)) throw new HttpError(403, 'You cannot remove that office');
  await prisma.roleAssignment.update({ where: { id: a.id }, data: { revokedAt: new Date(), revokeReason: reason } });
  await audit(actor.id, 'OFFICE_REVOKE', 'RoleAssignment', a.id, { reason, role: a.role });
  res.json({ ok: true });
});

userRoutes.post('/:id/status', async (req, res) => {
  const status = req.body?.status;
  if (status !== 'ACTIVE' && status !== 'SUSPENDED') throw new HttpError(400, 'Unknown status');
  const user = await manageable(String(req.params.id), res.locals.user);
  await prisma.user.update({ where: { id: user.id }, data: { status, tokenVersion: { increment: 1 } } });
  await audit(res.locals.user.id, `USER_${status}`, 'User', user.id);
  res.json({ ok: true });
});

userRoutes.post('/:id/reset', async (req, res) => {
  const user = await manageable(String(req.params.id), res.locals.user);
  const password = temporary();
  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordHash: await bcrypt.hash(password, 12), mustChangePassword: true,
      failedLoginAttempts: 0, lockedUntil: null, tokenVersion: { increment: 1 },
    },
  });
  await audit(res.locals.user.id, 'PASSWORD_RESET', 'User', user.id);
  let delivered = false;
  try {
    delivered = (await notify(user, 'Your Crater SDA Church portal password was reset',
      `Hello ${user.fullName.split(' ')[0]}, your password was reset. Sign in at ${env.origin}/login with this temporary password: ${password}. You will choose a new one next. Never share it.`)).reached;
  } catch (e) { console.error('Reset delivery failed:', (e as Error).message); }
  res.json({ delivered, temporaryPassword: delivered ? null : password });
});