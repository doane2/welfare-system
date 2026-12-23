import type { Prisma } from '../generated/prisma';
import { prisma } from './prisma';
import { audit } from './audit';
import { HttpError } from '../middleware/errorHandler';

const LEADER = ['CELL_LEADER', 'CELL_SECRETARY'] as const;

/** A leader must belong to the cell, so leaving it ends the appointment. */
export const revokeLeadership = (db: Prisma.TransactionClient, memberId: string, cellId: string, why: string) =>
  db.roleAssignment.updateMany({
    where: { cellId, revokedAt: null, role: { in: [...LEADER] }, user: { memberId } },
    data: { revokedAt: new Date(), revokeReason: why },
  });

/** Allocates unassigned members to a cell and transfers members from other cells. */
export async function moveMembers(ids: string[], cellId: string, reason: string | null, by: string) {
  const unique = [...new Set(ids.map(String))].slice(0, 200);
  if (!unique.length) throw new HttpError(400, 'Choose at least one member');
  const out = { assigned: 0, moved: 0, skipped: [] as string[] };
  await prisma.$transaction(async (db) => {
    const cell = await db.prayerCell.findUnique({ where: { id: cellId } });
    if (cell?.status !== 'ACTIVE') throw new HttpError(400, 'Choose an active cell');
    for (const id of unique) {
      const m = await db.member.findUnique({ where: { id } });
      if (!m) continue;
      if (m.status !== 'ACTIVE') { out.skipped.push(`${m.fullName} (not active)`); continue; }
      const cur = await db.cellMembership.findFirst({ where: { memberId: id, leftAt: null } });
      if (cur?.cellId === cellId) { out.skipped.push(`${m.fullName} (already in this cell)`); continue; }
      if (cur) {
        await db.cellMembership.update({ where: { id: cur.id }, data: { leftAt: new Date(), transferReason: reason ?? 'Moved by the clerk' } });
        await revokeLeadership(db, id, cur.cellId, 'Member moved to another prayer cell');
        out.moved++;
      } else out.assigned++;
      await db.cellMembership.create({ data: { memberId: id, cellId } });
    }
    await audit(by, 'MEMBER_CELL_BULK', 'PrayerCell', cellId, { assigned: out.assigned, moved: out.moved, reason }, db);
  }, { isolationLevel: 'Serializable', timeout: 30_000 });
  return out;
}