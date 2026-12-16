import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { authenticate, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';

export const memberRoutes = Router();
memberRoutes.use(authenticate, requireRole('CHURCH_CLERK'));

const phoneNumber = (v: unknown) => {
  const p = String(v ?? '').replace(/\D/g, '').replace(/^0/, '254');
  if (!/^254[17]\d{8}$/.test(p)) throw new HttpError(400, 'Enter a valid Kenyan phone number');
  return p;
};

memberRoutes.get('/', async (_req, res) => {
  res.json(await prisma.member.findMany({
    select: {
      id: true, membershipNo: true, fullName: true, phone: true, welfareUserId: true,
      cells: { where: { leftAt: null }, select: { cellId: true } },
    },
    orderBy: { fullName: 'asc' },
  }));
});

memberRoutes.post('/', async (req, res) => {
  const b = req.body ?? {};
  const fullName = String(b.fullName ?? '').trim();
  if (!fullName) throw new HttpError(400, 'Name required');
  if (!b.consent) throw new HttpError(400, 'The member’s consent is required');
  const phone = phoneNumber(b.phone);
  const by = res.locals.user.id;

  const member = await prisma.$transaction(async (db) => {
    if (await db.member.findFirst({ where: { phone, fullName: { equals: fullName, mode: 'insensitive' } } }))
      throw new HttpError(409, 'This member is already registered');
    const seq = await db.sequence.upsert({
      where: { key: 'MEMBER' }, create: { key: 'MEMBER', value: 1 }, update: { value: { increment: 1 } },
    });
    const created = await db.member.create({
      data: {
        membershipNo: `CSDA-${String(seq.value).padStart(4, '0')}`, fullName, phone,
        status: 'ACTIVE', consentAt: new Date(), verifiedById: by, verifiedAt: new Date(),
        history: { create: { toStatus: 'ACTIVE', changedById: by } },
      },
    });
    await audit(by, 'MEMBER_CREATE', 'Member', created.id, undefined, db);
    return created;
  }, { isolationLevel: 'Serializable' });
  res.status(201).json(member);
});

memberRoutes.post('/:id/cell', async (req, res) => {
  const memberId = String(req.params.id);
  const cellId = String(req.body?.cellId ?? '');
  const reason = String(req.body?.reason ?? '').trim();
  await prisma.$transaction(async (db) => {
    const cell = await db.prayerCell.findUnique({ where: { id: cellId } });
    if (cell?.status !== 'ACTIVE') throw new HttpError(400, 'Choose an active cell');
    const current = await db.cellMembership.findFirst({ where: { memberId, leftAt: null } });
    if (current?.cellId === cellId) throw new HttpError(409, 'Already in that cell');
    if (current) {
      if (!reason) throw new HttpError(400, 'A reason is required for a transfer');
      await db.cellMembership.update({ where: { id: current.id }, data: { leftAt: new Date(), transferReason: reason } });
    }
    await db.cellMembership.create({ data: { memberId, cellId } });
    await audit(res.locals.user.id, 'MEMBER_CELL', 'Member', memberId, { cellId, reason }, db);
  }, { isolationLevel: 'Serializable' });
  res.json({ ok: true });
});
