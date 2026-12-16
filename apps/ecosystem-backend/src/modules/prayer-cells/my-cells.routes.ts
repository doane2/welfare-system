import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { authenticate, requireRole } from '../../middleware/auth';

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
        where: { leftAt: null },
        select: { member: { select: { id: true, membershipNo: true, fullName: true, phone: true } } },
      },
    },
  }));
});
