import { prisma } from '../lib/prisma';
import { messageMember } from './messenger';

export async function sendReceipt(contributionId: string) {
  const c = await prisma.cellContribution.findUnique({ where: { id: contributionId }, include: { cell: true } });
  if (!c?.memberId || c.status !== 'POSTED') return;
  await messageMember(c.memberId, 'receipt', { amount: Number(c.amount).toLocaleString(), cell: c.cell.name, receipt: c.receiptNo },
    { related: ['CellContribution', c.id], once: true });
}

export async function sendFor(where: { id?: string; transactionCode?: string }) {
  const c = await prisma.cellContribution.findFirst({ where: { transaction: where } });
  if (c) await sendReceipt(c.id);
}

// Links a payment only when a full phone number matches exactly one member of the cell.
export async function memberByPhone(cellId: string, text: string) {
  const found = text.match(/(?<!\d)(?:254|0)([17]\d{8})(?!\d)/);
  if (!found) return undefined;
  const members = await prisma.member.findMany({
    where: { phone: `254${found[1]}`, cells: { some: { cellId, leftAt: null } } }, select: { id: true }, take: 2,
  });
  return members.length === 1 ? members[0].id : undefined;
}
