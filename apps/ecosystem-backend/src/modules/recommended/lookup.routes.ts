import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { has, signedIn, staff } from '../../lib/guards';
import { HttpError } from '../../middleware/errorHandler';

export const lookupRoutes = Router();
lookupRoutes.use(...signedIn);

// Member search for pickers. Only people with a church role or pastoral access can search, and no phone numbers are returned.
lookupRoutes.get('/members', async (req, res) => {
  const u = res.locals.user;
  const allowed = u.roles.some((r: any) => r.role !== 'MEMBER') || !!(await prisma.pastoralAccess.findFirst({ where: { userId: u.id, revokedAt: null } }));
  if (!allowed) throw new HttpError(403, 'Not allowed');
  const q = String(req.query.q ?? '').trim();
  if (q.length < 2) return void res.json([]);
  res.json(await prisma.member.findMany({
    where: { status: 'ACTIVE', OR: [{ fullName: { contains: q, mode: 'insensitive' } }, { membershipNo: { contains: q, mode: 'insensitive' } }] },
    take: 10, orderBy: { fullName: 'asc' }, select: { id: true, fullName: true, membershipNo: true },
  }));
});

lookupRoutes.get('/targets', staff('CHURCH_CLERK', 'CHURCH_ADMIN'), async (_req, res) => {
  const [departments, committees, cells] = await Promise.all([
    prisma.department.findMany({ where: { archivedAt: null }, orderBy: { name: 'asc' }, select: { id: true, name: true } }),
    prisma.committee.findMany({ where: { archivedAt: null }, orderBy: { name: 'asc' }, select: { id: true, name: true } }),
    prisma.prayerCell.findMany({ where: { status: 'ACTIVE' }, orderBy: { name: 'asc' }, select: { id: true, name: true } }),
  ]);
  res.json({ departments, committees, cells, canManage: has(res.locals.user, 'CHURCH_CLERK') });
});
