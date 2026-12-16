import { Router } from 'express';
import bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { authenticate, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';

export const userRoutes = Router();

userRoutes.post('/clerks', authenticate, requireRole('SYSTEM_ADMIN'), async (req, res) => {
  const { fullName, email, phone } = req.body ?? {};
  if (![fullName, email, phone].every((v) => typeof v === 'string' && v.trim()))
    throw new HttpError(400, 'fullName, email and phone required');
  const temporaryPassword = randomBytes(12).toString('base64url');
  const passwordHash = await bcrypt.hash(temporaryPassword, 12);
  const user = await prisma.$transaction(async (db) => {
    const clerks = await db.roleAssignment.count({
      where: { role: 'CHURCH_CLERK', revokedAt: null, OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] },
    });
    if (clerks >= 3) throw new HttpError(409, 'There are already three Church Clerks');
    const created = await db.user.create({
      data: {
        fullName: fullName.trim(), email: email.trim().toLowerCase(), phone: phone.trim(),
        passwordHash, status: 'ACTIVE',
        roles: { create: { role: 'CHURCH_CLERK', assignedById: res.locals.user.id } },
      },
    });
    await audit(res.locals.user.id, 'CLERK_CREATE', 'User', created.id, undefined, db);
    return created;
  }, { isolationLevel: 'Serializable' });
  res.status(201).json({ id: user.id, temporaryPassword });
});
