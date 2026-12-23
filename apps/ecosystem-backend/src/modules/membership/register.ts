import { prisma } from '../../lib/prisma';
import { findConflicts } from '../../lib/unique';
import { HttpError } from '../../middleware/errorHandler';
import { details } from './membership.routes';

const text = (v: unknown) => String(v ?? '').trim() || null;

export async function registerMember(b: any, o: { status: 'ACTIVE' | 'PENDING'; by: string | null; cellId: string | null }) {
  if (!b.consent) throw new HttpError(400, 'Consent is required');
  if (Object.values(b).some((v) => typeof v === 'string' && v.length > 200)) throw new HttpError(400, 'One of the answers is too long');
  const data = details(b);
  return prisma.$transaction(async (db) => {
    // Deliberately vague: these callers must not learn who else is in the register.
    if ((await findConflicts(data, undefined, db)).length) throw new HttpError(409, 'The name, phone or email is already in the register. Please see the Church Clerk');
    if (o.cellId && (await db.prayerCell.findUnique({ where: { id: o.cellId } }))?.status !== 'ACTIVE') throw new HttpError(400, 'Choose an active cell');
    const householdName = text(b.householdName);
    const householdId = householdName ? (await db.household.create({ data: { name: householdName } })).id : null;
    const seq = await db.sequence.upsert({ where: { key: 'MEMBER' }, create: { key: 'MEMBER', value: 1 }, update: { value: { increment: 1 } } });
    const verified = o.status === 'ACTIVE';
    const m = await db.member.create({
      data: {
        ...data, householdId, membershipNo: `CSDA-${String(seq.value).padStart(4, '0')}`,
        status: o.status, consentAt: new Date(), verifiedById: verified ? o.by : null, verifiedAt: verified ? new Date() : null,
        history: { create: { toStatus: o.status, changedById: o.by ?? 'SELF' } },
        cells: o.cellId ? { create: { cellId: o.cellId } } : undefined,
      },
    });
    await db.auditLog.create({ data: { userId: o.by, action: o.by ? 'MEMBER_CREATE' : 'MEMBER_SELF_REGISTER', entity: 'Member', entityId: m.id } });
    return m;
  }, { isolationLevel: 'Serializable' });
}