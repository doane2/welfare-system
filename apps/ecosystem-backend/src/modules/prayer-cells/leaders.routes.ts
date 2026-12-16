import { Router } from 'express';
import bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { authenticate, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';

export const leaderRoutes = Router();
leaderRoutes.use(authenticate, requireRole('CHURCH_CLERK'));

leaderRoutes.get('/', async (_req, res) => {
  res.json(await prisma.roleAssignment.findMany({
    where: { role: { in: ['CELL_LEADER', 'CELL_SECRETARY'] }, revokedAt: null },
    select: { id: true, role: true, cellId: true, user: { select: { fullName: true, email: true } } },
  }));
});

leaderRoutes.post('/', async (req, res) => {
  const { cellId, role, fullName, email, phone } = req.body ?? {};
  if (!['CELL_LEADER', 'CELL_SECRETARY'].includes(role)) throw new HttpError(400, 'Unknown position');
  if (![cellId, fullName, email, phone].every((v) => typeof v === 'string' && v.trim()))
    throw new HttpError(400, 'Cell, name, email and phone are required');
  const address = email.trim().toLowerCase();
  const temporary = randomBytes(12).toString('base64url');
  const passwordHash = await bcrypt.hash(temporary, 12);

  const result = await prisma.$transaction(async (db) => {
    const cell = await db.prayerCell.findUnique({ where: { id: cellId } });
    if (cell?.status !== 'ACTIVE') throw new HttpError(400, 'The cell is not active');
    if (await db.roleAssignment.findFirst({ where: { cellId, role, revokedAt: null } }))
      throw new HttpError(409, 'That position is filled. Revoke the holder first');
    let user = await db.user.findUnique({ where: { email: address } });
    const isNew = !user;
    if (user && user.status !== 'ACTIVE') throw new HttpError(400, 'That account is not active');
    user ??= await db.user.create({
      data: { fullName: fullName.trim(), email: address, phone: phone.trim(), passwordHash, status: 'ACTIVE' },
    });
    await db.roleAssignment.create({ data: { userId: user.id, role, cellId, assignedById: res.locals.user.id } });
    await audit(res.locals.user.id, 'LEADER_APPOINT', 'PrayerCell', cellId, { role, userId: user.id }, db);
    return { temporaryPassword: isNew ? temporary : null };
  }, { isolationLevel: 'Serializable' });
  res.status(201).json(result);
});

leaderRoutes.post('/:id/revoke', async (req, res) => {
  const reason = String(req.body?.reason ?? '').trim();
  if (!reason) throw new HttpError(400, 'A reason is required');
  const { count } = await prisma.roleAssignment.updateMany({
    where: { id: String(req.params.id), role: { in: ['CELL_LEADER', 'CELL_SECRETARY'] }, revokedAt: null },
    data: { revokedAt: new Date(), revokeReason: reason },
  });
  if (!count) throw new HttpError(404, 'Appointment not found');
  await audit(res.locals.user.id, 'LEADER_REVOKE', 'RoleAssignment', String(req.params.id), { reason });
  res.json({ ok: true });
});
