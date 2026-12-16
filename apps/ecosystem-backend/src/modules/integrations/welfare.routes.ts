import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { authenticate, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';

export const welfareRoutes = Router();
welfareRoutes.use(authenticate, requireRole('CHURCH_CLERK'));

type Match = { welfare_user_id: string; full_name: string; member_number: string | null; phone: string | null };

async function matches(memberId: string, memberNo: string) {
  const member = await prisma.member.findUnique({ where: { id: memberId } });
  if (!member) throw new HttpError(404, 'Member not found');
  return prisma.$queryRaw<Match[]>`
    SELECT * FROM eco_bridge.find_welfare_member(${member.phone ?? ''}::text, ${memberNo}::text)`;
}

welfareRoutes.get('/:memberId', async (req, res) => {
  res.json(await matches(String(req.params.memberId), String(req.query.memberNo ?? '').trim()));
});

welfareRoutes.post('/:memberId', async (req, res) => {
  const memberId = String(req.params.memberId);
  const { welfareUserId, memberNo } = req.body ?? {};
  const found = await matches(memberId, String(memberNo ?? '').trim());
  if (!found.some((m) => m.welfare_user_id === welfareUserId)) throw new HttpError(400, 'Not a match for this member');
  if (await prisma.member.findFirst({ where: { welfareUserId, id: { not: memberId } } }))
    throw new HttpError(409, 'That welfare record is linked to another member');
  await prisma.member.update({ where: { id: memberId }, data: { welfareUserId, welfareLinkedAt: new Date() } });
  await audit(res.locals.user.id, 'WELFARE_LINK', 'Member', memberId, { welfareUserId });
  res.json({ ok: true });
});