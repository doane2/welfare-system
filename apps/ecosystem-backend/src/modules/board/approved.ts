import { prisma } from '../../lib/prisma';

/** Budgets the Church Board has passed, and fully approved ones. */
export async function boardApprovedIds(): Promise<string[]> {
  const acts = await prisma.approvalAction.findMany({
    where: { action: { in: ['board_approve', 'cancel', 'reject', 'board_reject', 'board_amend'] } },
    orderBy: { createdAt: 'asc' }, select: { entityId: true, action: true },
  });
  const last = new Map(acts.map((a) => [a.entityId, a.action]));
  const rows = await prisma.budget.findMany({ where: { status: { notIn: ['DRAFT', 'REJECTED', 'CANCELLED'] } }, select: { id: true, status: true } });
  return rows.filter((b) => b.status === 'APPROVED' || last.get(b.id) === 'board_approve').map((b) => b.id);
}