import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { HttpError } from '../../middleware/errorHandler';
import { addMember, changeRole } from '../departments/departments.service';
import { appoint } from '../committees/committees.service';

export type AppointmentInput = {
  officeType: string; departmentId: string | null; committeeId: string | null; cellId: string | null; position: string | null;
  memberId: string; startsOn: Date; endsOn: Date; by: string;
};
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Appoints through the same code the department, committee and cell screens use, so permissions switch on exactly as they do today.
 * The term end date is written to the role assignment; authenticate() ignores a role after its endsAt, so access ends by itself.
 * A department roster entry stays until the Clerk retires it (history is kept).
 */
export async function activateAppointment(a: AppointmentInput): Promise<string> {
  const actor = await prisma.user.findUnique({ where: { id: a.by }, include: { roles: { where: { revokedAt: null } } } });
  if (!actor) throw new HttpError(403, 'The activating user was not found');
  const account = await prisma.user.findUnique({ where: { memberId: a.memberId } });

  if (a.officeType === 'DEPARTMENT_LEADER' || a.officeType === 'DEPARTMENT_ASSISTANT') {
    if (!a.departmentId) throw new HttpError(400, 'No department on this nomination');
    const role = a.officeType === 'DEPARTMENT_LEADER' ? 'LEADER' : 'ASSISTANT_LEADER';
    const row = await prisma.departmentMember.findFirst({ where: { departmentId: a.departmentId, memberId: a.memberId, leftAt: null } });
    let note = 'Already holds this seat';
    if (!row) note = (await addMember(actor, a.departmentId, { memberId: a.memberId, role })).note;
    else if (row.role !== role) note = (await changeRole(actor, a.departmentId, row.id, role)).note;
    if (account) {
      await prisma.roleAssignment.updateMany({
        where: { userId: account.id, role: 'DEPARTMENT_LEADER', departmentId: a.departmentId, revokedAt: null },
        data: { endsAt: a.endsOn },
      });
    }
    return `${note}. Ends ${ymd(a.endsOn)}`;
  }

  if (a.officeType === 'COMMITTEE_SEAT') {
    if (!a.committeeId) throw new HttpError(400, 'No committee on this nomination');
    if (!account) throw new HttpError(409, 'The nominee has no portal account yet. Create one, then activate again');
    const position = (a.position ?? 'MEMBER').trim().toUpperCase().replace(/\s+/g, '_') || 'MEMBER';
    await appoint(actor, a.committeeId, { userId: account.id, position, startsAt: ymd(a.startsOn), endsAt: ymd(a.endsOn) });
    return `Appointed to the committee until ${ymd(a.endsOn)}`;
  }

  if (a.officeType === 'CELL_LEADER' || a.officeType === 'CELL_SECRETARY') {
    if (!a.cellId) throw new HttpError(400, 'No prayer cell on this nomination');
    if (!account) throw new HttpError(409, 'The nominee has no portal account yet. Create one, then activate again');
    const role = a.officeType === 'CELL_LEADER' ? 'CELL_LEADER' : 'CELL_SECRETARY';
    await prisma.$transaction(async (db) => {
      const cell = await db.prayerCell.findUnique({ where: { id: a.cellId! } });
      if (cell?.status !== 'ACTIVE') throw new HttpError(400, 'The cell is not active');
      if (await db.roleAssignment.findFirst({ where: { cellId: a.cellId!, role, revokedAt: null } })) throw new HttpError(409, 'That position is filled. Revoke the holder first');
      await db.roleAssignment.create({ data: { userId: account.id, role, cellId: a.cellId!, assignedById: a.by, endsAt: a.endsOn } });
      await audit(a.by, 'LEADER_APPOINT', 'PrayerCell', a.cellId!, { role, userId: account.id, via: 'nomination' }, db);
    }, { isolationLevel: 'Serializable' });
    return `Appointed until ${ymd(a.endsOn)}`;
  }
  throw new HttpError(400, 'Unknown office');
}
