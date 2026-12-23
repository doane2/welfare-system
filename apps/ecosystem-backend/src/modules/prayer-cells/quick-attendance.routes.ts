import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { authenticate, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';
import { dateOnly, text } from '../../lib/guards';

/** Offline-friendly attendance. The phone keeps a queue and sends it here when the connection returns. Safe to repeat: clientId is unique. */
export const quickRoutes = Router();
quickRoutes.use(authenticate, requireRole('CELL_LEADER', 'CELL_SECRETARY'));
const cellsOf = (u: any): string[] => [...new Set<string>(u.roles.filter((r: any) => String(r.role).startsWith('CELL_') && r.cellId).map((r: any) => r.cellId))];

quickRoutes.get('/cells', async (_req, res) => {
  const cells = await prisma.prayerCell.findMany({
    where: { id: { in: cellsOf(res.locals.user) }, status: 'ACTIVE' }, orderBy: { name: 'asc' },
    include: { memberships: { where: { leftAt: null }, include: { member: { select: { id: true, fullName: true } } } } },
  });
  res.json(cells.map((c) => ({ id: c.id, name: c.name, members: c.memberships.map((m) => m.member).sort((a, b) => a.fullName.localeCompare(b.fullName)) })));
});

quickRoutes.post('/sync', async (req, res) => {
  const u = res.locals.user, mine = cellsOf(u);
  const items: any[] = Array.isArray(req.body?.items) ? req.body.items.slice(0, 50) : [];
  const results: { clientId: string; status: string; error?: string }[] = [];
  for (const it of items) {
    const clientId = String(it?.clientId ?? '');
    try {
      if (!/^[0-9a-f-]{20,40}$/i.test(clientId)) throw new HttpError(400, 'Bad record id');
      const cellId = String(it.cellId ?? '');
      if (!mine.includes(cellId)) throw new HttpError(403, 'Not your cell');
      if (await prisma.cellActivity.findUnique({ where: { clientId } })) { results.push({ clientId, status: 'duplicate' }); continue; }
      const cell = await prisma.prayerCell.findUnique({ where: { id: cellId } });
      if (cell?.status !== 'ACTIVE') throw new HttpError(409, 'This cell is not active');
      const heldOn = dateOnly(it.heldOn, 'The date');
      if (heldOn > new Date()) throw new HttpError(400, 'The date cannot be in the future');
      const present = new Set<string>(Array.isArray(it.presentIds) ? it.presentIds.map(String) : []);
      const members = await prisma.cellMembership.findMany({ where: { cellId, leftAt: null }, select: { memberId: true } });
      const made = await prisma.cellActivity.create({
        data: {
          cellId, clientId, title: text(it.title, 'Title', 120), heldOn, recordedById: u.id,
          attendance: { create: members.map((m) => ({ memberId: m.memberId, status: present.has(m.memberId) ? ('PRESENT' as const) : ('ABSENT' as const) })) },
        },
      });
      await audit(u.id, 'ATTENDANCE_RECORD_OFFLINE', 'CellActivity', made.id);
      results.push({ clientId, status: 'created' });
    } catch (e: any) {
      if (e?.code === 'P2002') results.push({ clientId, status: 'duplicate' });
      else results.push({ clientId, status: 'error', error: String(e?.message ?? 'Failed').slice(0, 200) });
    }
  }
  res.json({ results });
});
