import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { authenticate, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';

export const cellRoutes = Router();
cellRoutes.use(authenticate, requireRole('CHURCH_CLERK'));

const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const code = (v: unknown) => {
  const c = String(v ?? '').replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z0-9]{3,20}$/.test(c)) throw new HttpError(400, 'Account code must be 3 to 20 letters or numbers');
  return c;
};

cellRoutes.get('/', async (_req, res) => {
  res.json(await prisma.prayerCell.findMany({ include: { aliases: true }, orderBy: { name: 'asc' } }));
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
