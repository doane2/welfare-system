import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { authenticate, requireRole } from '../../middleware/auth';
import { celebrationsFor } from '../../lib/celebrations';

export const dashboardRoutes = Router();
const sum = (rows: { amount: unknown }[]) => rows.reduce((t, r) => t + Math.round(Number(r.amount) * 100), 0) / 100;

dashboardRoutes.get('/', authenticate, requireRole('MEMBER', 'CELL_LEADER', 'CELL_SECRETARY'), async (_req, res) => {
  const u = res.locals.user;
  const officerOf: string[] = u.roles.filter((r: any) => r.cellId && r.role.startsWith('CELL_')).map((r: any) => r.cellId);
  const joined = u.memberId ? await prisma.cellMembership.findMany({ where: { memberId: u.memberId, leftAt: null } }) : [];
  const month = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' }).slice(0, 7);
  const since = new Date(`${month}-01T00:00:00+03:00`);
  const cells = [];
  for (const id of new Set([...officerOf, ...joined.map((j) => j.cellId)])) {
    const cell = await prisma.prayerCell.findUniqueOrThrow({ where: { id } });
    const harambees = await prisma.harambee.findMany({
      where: { cellId: id, status: 'OPEN' }, include: { contributions: { where: { status: 'POSTED' } } },
    });
    let officer = null;
    if (officerOf.includes(id)) {
      const meeting = await prisma.cellActivity.findFirst({ where: { cellId: id }, orderBy: { heldOn: 'desc' }, include: { attendance: true } });
      officer = {
        roster: (await prisma.cellMembership.findMany({ where: { cellId: id, leftAt: null, member: { status: { notIn: ['TRANSFERRED', 'DECEASED'] } } }, include: { member: true } })).map((m) => m.member.fullName),
        attendance: (await prisma.cellActivity.findMany({ where: { cellId: id }, orderBy: { heldOn: 'desc' }, take: 8, include: { attendance: true } }))
          .reverse().map((a) => ({ label: a.heldOn.toISOString().slice(5, 10), value: a.attendance.filter((x) => x.status === 'PRESENT').length })),
        recent: (await prisma.cellContribution.findMany({ where: { cellId: id, status: 'POSTED' }, orderBy: { paidAt: 'desc' }, take: 5 }))
          .map((c) => ({ id: c.id, name: c.contributorName, amount: Number(c.amount) })),
        outstanding: (await prisma.pledge.findMany({
          where: { cancelledAt: null, harambee: { cellId: id, status: 'OPEN' } },
          include: { contributions: { where: { status: 'POSTED' } } },
        })).reduce((t, p) => t + Math.max(0, Number(p.amount) - sum(p.contributions)), 0),
        members: await prisma.cellMembership.count({ where: { cellId: id, leftAt: null, member: { status: { notIn: ['TRANSFERRED', 'DECEASED'] } } } }),
        thisMonth: sum(await prisma.cellContribution.findMany({ where: { cellId: id, status: 'POSTED', paidAt: { gte: since } } })),
        awaitingConfirmation: await prisma.cellContribution.count({ where: { cellId: id, status: 'PENDING_CONFIRMATION' } }),
        followUps: await prisma.visitor.count({ where: { cellId: id, consentToContact: true, followedUpAt: null } }),
        lastMeeting: meeting && `${meeting.attendance.filter((a) => a.status === 'PRESENT').length} of ${meeting.attendance.length} present`,
      };
    }
    cells.push({
      id, name: cell.name, officer,
      harambees: harambees.map((h) => ({ id: h.id, title: h.title, target: Number(h.targetAmount), raised: sum(h.contributions) })),
    });
  }
  const mine = u.memberId ? await prisma.cellContribution.findMany({
    where: { memberId: u.memberId, status: 'POSTED' }, orderBy: { paidAt: 'desc' }, take: 50,
    select: { id: true, receiptNo: true, amount: true, paidAt: true },
  }) : [];
  const ids = cells.map((c) => c.id);
  const inScope = { OR: [{ cellId: null, departmentId: null }, { cellId: { in: ids } }] };
  res.json({
    cells, mine, celebrations: await celebrationsFor(u.memberId, ids),
    pledges: u.memberId ? await prisma.pledge.findMany({
      where: { memberId: u.memberId, cancelledAt: null }, include: { harambee: { select: { title: true } } },
    }) : [],
    notices: await prisma.announcement.findMany({ where: { publishedAt: { lte: new Date() }, ...inScope }, orderBy: { publishedAt: 'desc' }, take: 5 }),
    events: await prisma.event.findMany({ where: { startsAt: { gte: new Date() }, ...inScope }, orderBy: { startsAt: 'asc' }, take: 5 }),
  });
});