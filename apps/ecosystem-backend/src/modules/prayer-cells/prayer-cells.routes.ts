import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { moveMembers, revokeLeadership } from '../../lib/cellMove';
import { authenticate, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';

export const cellRoutes = Router();
cellRoutes.use(authenticate, requireRole('CHURCH_CLERK'));

const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const code = (v: unknown) => {
  const c = String(v ?? '').replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z0-9]{3,12}$/.test(c)) throw new HttpError(400, 'Account code must be 3 to 12 letters or numbers');
  return c;
};

cellRoutes.get('/', async (_req, res) => {
  res.json(await prisma.prayerCell.findMany({ include: { aliases: true, _count: { select: { memberships: { where: { leftAt: null, member: { status: { notIn: ['TRANSFERRED', 'DECEASED'] } } } } } } }, orderBy: { name: 'asc' } }));
});

cellRoutes.post('/', async (req, res) => {
  const b = req.body ?? {};
  const name = text(b.name);
  if (!name) throw new HttpError(400, 'Name required');
  const cell = await prisma.prayerCell.create({
    data: {
      name, description: text(b.description), meetingDay: text(b.meetingDay), venue: text(b.venue),
      createdById: res.locals.user.id, aliases: { create: { alias: code(b.accountCode), isPrimary: true } },
    },
    include: { aliases: true },
  });
  await audit(res.locals.user.id, 'CELL_CREATE', 'PrayerCell', cell.id, { name });
  res.status(201).json(cell);
});

cellRoutes.patch('/:id', async (req, res) => {
  const b = req.body ?? {};
  const data = { name: text(b.name), description: text(b.description), meetingDay: text(b.meetingDay), venue: text(b.venue) };
  const cell = await prisma.prayerCell.update({ where: { id: String(req.params.id) }, data });
  await audit(res.locals.user.id, 'CELL_UPDATE', 'PrayerCell', cell.id, JSON.parse(JSON.stringify(data)));
  res.json(cell);
});

cellRoutes.post('/:id/aliases', async (req, res) => {
  const alias = await prisma.cellAccountAlias.create({
    data: { cellId: String(req.params.id), alias: code(req.body?.alias) },
  });
  await audit(res.locals.user.id, 'CELL_ALIAS_ADD', 'PrayerCell', alias.cellId, { alias: alias.alias });
  res.status(201).json(alias);
});

cellRoutes.post('/:id/status', async (req, res) => {
  const status = req.body?.status;
  const reason = text(req.body?.reason);
  if (!['ACTIVE', 'INACTIVE', 'REVOKED'].includes(status)) throw new HttpError(400, 'Unknown status');
  if (status !== 'ACTIVE' && !reason) throw new HttpError(400, 'A reason is required');
  const cell = await prisma.prayerCell.update({
    where: { id: String(req.params.id) },
    data: { status, statusReason: reason ?? null },
  });
  await audit(res.locals.user.id, 'CELL_STATUS', 'PrayerCell', cell.id, { status, reason: reason ?? null });
  res.json(cell);
});

// Current members of one cell, with their leadership position if any.
cellRoutes.get('/:id/members', async (req, res) => {
  const id = String(req.params.id);
  const q = String(req.query.q ?? '').trim();
  const rows = await prisma.cellMembership.findMany({
    where: {
      cellId: id, leftAt: null,
      member: {
        status: 'ACTIVE',
        ...(q ? { OR: [{ fullName: { contains: q, mode: 'insensitive' } }, { membershipNo: { contains: q, mode: 'insensitive' } }, { phone: { contains: q } }] } : {}),
      },
    },
    select: { joinedAt: true, member: { select: { id: true, membershipNo: true, fullName: true, phone: true, email: true, gender: true } } },
    orderBy: { member: { fullName: 'asc' } },
    take: 500,
  });
  const leaders = await prisma.roleAssignment.findMany({
    where: { cellId: id, revokedAt: null, role: { in: ['CELL_LEADER', 'CELL_SECRETARY'] } },
    select: { role: true, user: { select: { memberId: true } } },
  });
  res.json(rows.map((r) => ({ ...r.member, joinedAt: r.joinedAt, position: leaders.find((l) => l.user.memberId === r.member.id)?.role ?? null })));
});

// Allocate unassigned members to this cell, or transfer them in from other cells.
cellRoutes.post('/:id/members', async (req, res) => {
  const ids = Array.isArray(req.body?.memberIds) ? req.body.memberIds : [];
  res.json(await moveMembers(ids, String(req.params.id), text(req.body?.reason) ?? null, res.locals.user.id));
});

cellRoutes.post('/:id/members/remove', async (req, res) => {
  const cellId = String(req.params.id);
  const ids: string[] = Array.isArray(req.body?.memberIds) ? [...new Set<string>(req.body.memberIds.map(String))].slice(0, 200) : [];
  const reason = text(req.body?.reason);
  if (!ids.length) throw new HttpError(400, 'Choose at least one member');
  if (!reason) throw new HttpError(400, 'A reason is required');
  let removed = 0;
  await prisma.$transaction(async (db) => {
    for (const memberId of ids) {
      const { count } = await db.cellMembership.updateMany({ where: { cellId, memberId, leftAt: null }, data: { leftAt: new Date(), transferReason: reason } });
      if (count) { removed += count; await revokeLeadership(db, memberId, cellId, 'Member removed from the prayer cell'); }
    }
    await audit(res.locals.user.id, 'CELL_MEMBERS_REMOVE', 'PrayerCell', cellId, { removed, reason }, db);
  }, { isolationLevel: 'Serializable', timeout: 30_000 });
  res.json({ removed });
});