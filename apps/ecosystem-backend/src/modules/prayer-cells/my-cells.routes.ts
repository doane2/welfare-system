import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { authenticate, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';
import { issueInvite } from '../../lib/invite';
import { tellClerks } from '../../lib/inbox';
import { registerMember } from '../membership/register';

export const myCellRoutes = Router();

myCellRoutes.get('/', authenticate, requireRole('CELL_LEADER', 'CELL_SECRETARY'), async (_req, res) => {
  const ids = res.locals.user.roles
    .filter((r: { role: string; cellId: string | null }) => r.role.startsWith('CELL_') && r.cellId)
    .map((r: { cellId: string }) => r.cellId);
  res.json(await prisma.prayerCell.findMany({
    where: { id: { in: ids }, status: 'ACTIVE' },
    select: {
      id: true, name: true,
      memberships: {
        where: { leftAt: null, member: { status: 'ACTIVE' } },
        select: { member: { select: { id: true, membershipNo: true, fullName: true, phone: true } } },
      },
    },
  }));
});

myCellRoutes.post('/:cellId/members', authenticate, requireRole('CELL_LEADER', 'CELL_SECRETARY'), async (req, res) => {
  const u = res.locals.user, cellId = String(req.params.cellId), b = req.body ?? {};
  if (!u.roles.some((r: { role: string; cellId: string | null }) => r.role.startsWith('CELL_') && r.cellId === cellId)) throw new HttpError(403, 'That is not your prayer cell');
  const m = await registerMember(b, { status: 'ACTIVE', by: u.id, cellId });
  const invite = b.sendInvite ? await issueInvite(m.id, u.id).catch(() => null) : null;
  await tellClerks('Member registered by a cell leader', `${m.fullName} (${m.membershipNo})`);
  // The activation link is never returned to the leader.
  res.status(201).json({ fullName: m.fullName, membershipNo: m.membershipNo, invited: invite?.state === 'sent' });
});