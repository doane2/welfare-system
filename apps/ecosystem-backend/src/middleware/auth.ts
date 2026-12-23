import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { prisma } from '../lib/prisma';
import { AT_COOKIE, readCookie, setSession } from '../lib/cookies';
import { HttpError } from './errorHandler';
import type { RoleName } from '../generated/prisma';

export const sign = (id: string, v: number) => jwt.sign({ id, v }, env.jwtSecret, { expiresIn: '8h', algorithm: 'HS256' });

export const authenticate: RequestHandler = async (req, res, next) => {
  const cookie = readCookie(req, AT_COOKIE);
  const raw = cookie || (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
  let claims: { id?: string; v?: number; iat?: number; aud?: unknown };
  try {
    claims = jwt.verify(raw, env.jwtSecret, { algorithms: ['HS256'] }) as typeof claims;
  } catch {
    throw new HttpError(401, 'Please sign in');
  }
  if (typeof claims.id !== 'string' || claims.aud) throw new HttpError(401, 'Please sign in');

  const now = new Date();
  const user = await prisma.user.findUnique({
    where: { id: claims.id },
    include: { roles: { where: { revokedAt: null, startsAt: { lte: now }, OR: [{ endsAt: null }, { endsAt: { gt: now } }] } } },
  });
  if (!user || user.status !== 'ACTIVE' || user.tokenVersion !== claims.v) throw new HttpError(401, 'Please sign in');

  // One login, many hats: an account linked to a member record can always use the member pages.
  if (user.memberId && !user.roles.some((r) => r.role === 'MEMBER')) {
    user.roles.push({ role: 'MEMBER', cellId: null, departmentId: null, committeeId: null } as any);
  }

  // Pastors, elders and department secretaries are read from church records on every request, so access ends with the office.
  if (user.memberId) {
    const roles = user.roles as any[];
    const add = (role: string, departmentId: string | null = null) => roles.push({ role, cellId: null, departmentId, committeeId: null });
    const [offices, desks] = await Promise.all([
      prisma.churchOffice.findMany({ where: { memberId: user.memberId, office: { in: ['PASTOR', 'ELDER'] }, revokedAt: null, startsAt: { lte: now }, OR: [{ endsAt: null }, { endsAt: { gt: now } }] } }),
      prisma.departmentMember.findMany({ where: { memberId: user.memberId, role: 'SECRETARY', leftAt: null, department: { archivedAt: null } } }),
    ]);
    for (const o of offices) add(o.office);
    for (const d of desks) if (!roles.some((r) => r.role === 'DEPARTMENT_LEADER' && r.departmentId === d.departmentId)) add('DEPARTMENT_LEADER', d.departmentId);
  }

  // Sliding session: active people stay signed in, idle ones fall out after 8 hours.
  if (cookie && claims.iat && Date.now() / 1000 - claims.iat > 1800) setSession(res, sign(user.id, user.tokenVersion));
  res.locals.user = user;
  next();
};

export const requireRole = (...allowed: RoleName[]): RequestHandler => (_req, res, next) => {
  const user = res.locals.user;
  if (user.mustChangePassword) throw new HttpError(403, 'Change your password first');
  if (!user.roles.some((r: { role: RoleName }) => allowed.includes(r.role))) throw new HttpError(403, 'Not allowed');
  next();
};