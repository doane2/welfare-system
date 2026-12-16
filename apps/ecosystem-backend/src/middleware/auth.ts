import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { prisma } from '../lib/prisma';
import { HttpError } from './errorHandler';
import type { RoleName } from '../generated/prisma';

export const sign = (id: string, v: number) => jwt.sign({ id, v }, env.jwtSecret, { expiresIn: '8h' });

export const authenticate: RequestHandler = async (req, res, next) => {
  let claims: { id: string; v: number };
  try {
    claims = jwt.verify((req.headers.authorization ?? '').replace('Bearer ', ''), env.jwtSecret) as typeof claims;
  } catch {
    throw new HttpError(401, 'Please sign in');
  }
  const now = new Date();
  const user = await prisma.user.findUnique({
    where: { id: claims.id },
    include: { roles: { where: { revokedAt: null, OR: [{ endsAt: null }, { endsAt: { gt: now } }] } } },
  });
  if (!user || user.status !== 'ACTIVE' || user.tokenVersion !== claims.v) throw new HttpError(401, 'Please sign in');
  res.locals.user = user;
  next();
};

export const requireRole = (...allowed: RoleName[]): RequestHandler => (_req, res, next) => {
  const user = res.locals.user;
  if (user.mustChangePassword) throw new HttpError(403, 'Change your password first');
  if (!user.roles.some((r: { role: RoleName }) => allowed.includes(r.role))) throw new HttpError(403, 'Not allowed');
  next();
};
