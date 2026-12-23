/** Actions on a budget that end the Church Board's approval: the Board's own approval only stands until one of these happens after it. */
const RESET = ['cancel', 'reject', 'board_reject', 'board_amend'];

/** Returns the note of the Church Board's approval of this budget while it still stands, otherwise null. */
export async function boardApproval(db: any, budgetId: string): Promise<string | null> {
  const rows: any[] = await db.approvalAction.findMany({
    where: { entity: 'budget', entityId: budgetId, action: { in: ['board_approve', ...RESET] } },
    orderBy: { createdAt: 'desc' }, take: 1,
  });
  const last = rows[0];
  return last && last.action === 'board_approve' ? (last.comment || 'Approved by the Church Board') : null;
}