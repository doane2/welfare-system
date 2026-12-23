import { Router } from 'express';
import { env } from '../../config/env';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { issueInvite, type InviteResult } from '../../lib/invite';
import { authenticate, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';
import { notify } from '../../services/notify';

export const leaderRoutes = Router();
leaderRoutes.use(authenticate, requireRole('CHURCH_CLERK'));

const label = (role: string) => (role === 'CELL_LEADER' ? 'Chairperson' : 'Secretary');

leaderRoutes.get('/', async (_req, res) => {
  res.json(await prisma.roleAssignment.findMany({
    where: { role: { in: ['CELL_LEADER', 'CELL_SECRETARY'] }, revokedAt: null },
    select: { id: true, role: true, cellId: true, user: { select: { fullName: true, email: true, memberId: true } } },
  }));
});

// A leader is always picked from the cell's own members.
leaderRoutes.post('/', async (req, res) => {
  const { cellId, role, memberId } = req.body ?? {};
  if (!['CELL_LEADER', 'CELL_SECRETARY'].includes(role)) throw new HttpError(400, 'Unknown position');
  if (typeof cellId !== 'string' || typeof memberId !== 'string' || !cellId || !memberId) throw new HttpError(400, 'Choose a cell and a member');
  const by = res.locals.user.id;

  const member = await prisma.member.findUnique({ where: { id: memberId } });
  if (!member || member.status !== 'ACTIVE') throw new HttpError(400, 'Choose an active member');
  if (!(await prisma.cellMembership.findFirst({ where: { memberId, cellId, leftAt: null } })))
    throw new HttpError(400, 'Only members of this prayer cell can be appointed to lead it');
  if (!member.email || !member.phone) throw new HttpError(400, 'Add this member’s email and phone in the register first. Leaders sign in with their email');

  const result = await prisma.$transaction(async (db) => {
    const cell = await db.prayerCell.findUnique({ where: { id: cellId } });
    if (cell?.status !== 'ACTIVE') throw new HttpError(400, 'The cell is not active');
    if (await db.roleAssignment.findFirst({ where: { cellId, role, revokedAt: null } }))
      throw new HttpError(409, 'That position is filled. Revoke the holder first');
    let user = await db.user.findUnique({ where: { memberId } });
    if (user && !['ACTIVE', 'INVITED'].includes(user.status)) throw new HttpError(400, 'That member’s portal account is not active');
    if (!user) {
      const clash = await db.user.findFirst({ where: { OR: [{ email: member.email! }, { phone: member.phone! }] } });
      if (clash) throw new HttpError(409, 'This email or phone already belongs to another portal account');
      user = await db.user.create({
        data: { fullName: member.fullName, email: member.email, phone: member.phone!, memberId, status: 'INVITED', mustChangePassword: false, roles: { create: { role: 'MEMBER', assignedById: by } } },
      });
    }
    await db.roleAssignment.create({ data: { userId: user.id, role, cellId, assignedById: by } });
    await audit(by, 'LEADER_APPOINT', 'PrayerCell', cellId, { role, userId: user.id, memberId }, db);
    return { activated: user.status === 'ACTIVE' && !!user.passwordHash, cellName: cell.name };
  }, { isolationLevel: 'Serializable' });

  const note = `You have been appointed ${label(role)} of the ${result.cellName} prayer cell.`;
  let notice: InviteResult;
  if (!result.activated) {
    notice = await issueInvite(memberId, by, { appointment: note });
  } else {
    try {
      const d = await notify({ email: member.email, phone: member.phone }, 'Your Crater SDA prayer cell appointment',
        `Crater SDA Church: Hello ${member.fullName.split(' ')[0]}, ${note} Sign in at ${env.origin}/login. You will be asked for a code we send to your email or phone.`);
      notice = d.reached ? { state: 'sent', via: [d.email && 'email', d.sms && !d.smsSandbox && 'SMS'].filter(Boolean) as string[] } : { state: 'failed', reason: 'The notice could not be delivered' };
    } catch { notice = { state: 'failed', reason: 'The notice could not be delivered' }; }
  }
  res.status(201).json({ ok: true, activated: result.activated, notice });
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