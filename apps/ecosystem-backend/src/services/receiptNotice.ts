import { prisma } from '../lib/prisma';
import { notify } from './notify';

export async function sendReceipt(contributionId: string) {
  const c = await prisma.cellContribution.findUnique({ where: { id: contributionId }, include: { member: true, cell: true } });
  if (!c?.member || c.status !== 'POSTED') return;
  await notify(c.member, 'Crater SDA receipt',
    `Crater SDA: received KES ${Number(c.amount).toLocaleString()} for ${c.cell.name}. Receipt ${c.receiptNo}.`);
}