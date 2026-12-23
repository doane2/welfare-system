import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { OFFICES, ROLE_LIMIT, activeWhere } from '../../lib/roleLimits';
import { authenticate, requireRole } from '../../middleware/auth';
import { channels, smsSandbox } from '../../services/notify';

export const overviewRoutes = Router();

const TZ = 'Africa/Nairobi';
const DAY = 864e5;
const num = (v: unknown) => Number(v ?? 0);
const has = (u: any, ...r: string[]) => u.roles.some((x: { role: string }) => r.includes(x.role));
const dayKey = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: TZ });
const monthKey = (d: Date) => dayKey(d).slice(0, 7);
function lastMonths(count: number) {
  const [y, m] = monthKey(new Date()).split('-').map(Number);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - (count - 1 - i), 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  });
}
const monthLabel = (k: string) => new Date(`${k}-01T12:00:00Z`).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
const bucket = (rows: { at: Date; v: number }[], months: string[]) =>
  months.map((k) => ({ label: monthLabel(k), value: Math.round(rows.filter((r) => monthKey(r.at) === k).reduce((t, r) => t + r.v, 0) * 100) / 100 }));

type Gone = 'TRANSFERRED' | 'DECEASED';
const CURRENT = { status: { notIn: ['TRANSFERRED', 'DECEASED'] as Gone[] } };

/** Total membership excludes transferred and deceased members, which are counted separately. */
async function membershipData(months: string[], since: Date) {
  const [total, byStatus, recent, pending, linked, noCell] = await Promise.all([
    prisma.member.count({ where: CURRENT }),
    prisma.member.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.member.findMany({ where: { createdAt: { gte: since }, ...CURRENT }, select: { createdAt: true } }),
    prisma.member.count({ where: { status: 'PENDING' } }),
    prisma.member.count({ where: { welfareUserId: { not: null }, ...CURRENT } }),
    prisma.member.count({ where: { status: 'ACTIVE', cells: { none: { leftAt: null } } } }),
  ]);
  const gone = (s: Gone) => byStatus.find((r) => r.status === s)?._count._all ?? 0;
  return {
    total, dedications: await prisma.childDedication.count({ where: { status: 'REQUESTED' } }), transferred: gone('TRANSFERRED'), deceased: gone('DECEASED'),
    pending, welfareLinked: linked, withoutCell: noCell,
    byStatus: byStatus.filter((r) => r.status !== 'TRANSFERRED' && r.status !== 'DECEASED').map((r) => ({ label: r.status, value: r._count._all })),
    growth: bucket(recent.map((r) => ({ at: r.createdAt, v: 1 })), months),
  };
}

async function cellsData(monthStart: Date) {
  const since30 = new Date(Date.now() - 30 * DAY);
  const [cells, roster, money, reports] = await Promise.all([
    prisma.prayerCell.findMany({ select: { id: true, name: true, status: true } }),
    prisma.cellMembership.groupBy({ by: ['cellId'], where: { leftAt: null, member: { status: { notIn: ['TRANSFERRED', 'DECEASED'] } } }, _count: { _all: true } }),
    prisma.cellContribution.groupBy({ by: ['cellId'], where: { status: 'POSTED', paidAt: { gte: since30 } }, _sum: { amount: true } }),
    prisma.cellReport.count({ where: { status: 'PUBLISHED', publishedAt: { gte: monthStart } } }),
  ]);
  const members = new Map(roster.map((r) => [r.cellId, r._count._all]));
  const given = new Map(money.map((r) => [r.cellId, num(r._sum.amount)]));
  const active = cells.filter((c) => c.status === 'ACTIVE');
  const perCell = active.map((c) => ({ name: c.name, members: members.get(c.id) ?? 0, given: given.get(c.id) ?? 0 }));
  return {
    active: active.length, reportsThisMonth: reports,
    inCells: perCell.reduce((t, c) => t + c.members, 0), given30: perCell.reduce((t, c) => t + c.given, 0), perCell,
  };
}

async function governanceData(months: string[], since: Date, titles: boolean) {
  const now = new Date();
  const [upcoming, agenda, resolutions, overdue, committees, meetings, review] = await Promise.all([
    prisma.meeting.findMany({ where: { startsAt: { gte: now }, status: 'SCHEDULED' }, orderBy: { startsAt: 'asc' }, take: 5, include: { committee: { select: { name: true } } } }),
    prisma.agendaItem.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.resolution.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.resolution.count({ where: { status: { in: ['OPEN', 'IN_PROGRESS'] }, dueOn: { lt: now } } }),
    prisma.committee.count({ where: { isActive: true, archivedAt: null } }),
    prisma.meeting.findMany({ where: { startsAt: { gte: since } }, select: { startsAt: true } }),
    prisma.agendaItem.count({ where: { status: { in: ['SUBMITTED', 'UNDER_REVIEW'] } } }),
  ]);
  return {
    committees, awaitingReview: review, overdueResolutions: overdue,
    // Titles of upcoming meetings are shown to the church officers only.
    upcoming: upcoming.map((m) => ({ id: m.id, at: m.startsAt, title: titles ? m.title : null, committee: titles ? m.committee.name : null })),
    agenda: agenda.map((r) => ({ label: r.status, value: r._count._all })),
    resolutions: resolutions.map((r) => ({ label: r.status, value: r._count._all })),
    meetings: bucket(meetings.map((m) => ({ at: m.startsAt, v: 1 })), months),
  };
}

async function financeData(months: string[], since: Date) {
  const [budgets, requests, awaiting, unmatched, contributions, disbursements, income] = await Promise.all([
    prisma.budget.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.financialRequest.groupBy({ by: ['status'], _count: { _all: true }, _sum: { amount: true } }),
    prisma.financialRequest.aggregate({ where: { status: 'APPROVED', disbursement: { is: null } }, _count: { _all: true }, _sum: { amount: true } }),
    prisma.mpesaTransaction.aggregate({ where: { route: 'UNMATCHED' }, _count: { _all: true }, _sum: { amount: true } }),
    prisma.cellContribution.findMany({ where: { status: 'POSTED', paidAt: { gte: since } }, select: { paidAt: true, amount: true } }),
    prisma.disbursement.findMany({ where: { paidAt: { gte: since } }, select: { paidAt: true, amount: true } }),
    prisma.income.findMany({ where: { receivedOn: { gte: since }, voidedAt: null }, select: { receivedOn: true, amount: true } }),
  ]);
  const pending = requests.filter((r) => ['SUBMITTED', 'UNDER_REVIEW'].includes(r.status));
  const approvedBudgets = budgets.filter((b) => b.status === 'APPROVED').reduce((t, b) => t + b._count._all, 0);
  const totalBudgets = budgets.reduce((t, b) => t + b._count._all, 0);
  return {
    pendingRequests: pending.reduce((t, r) => t + r._count._all, 0),
    pendingAmount: pending.reduce((t, r) => t + num(r._sum.amount), 0),
    awaitingDisbursement: { count: awaiting._count._all, amount: num(awaiting._sum.amount) },
    unmatched: { count: unmatched._count._all, amount: num(unmatched._sum.amount) },
    budgetsApprovedPct: totalBudgets ? Math.round((approvedBudgets / totalBudgets) * 100) : 0,
    budgets: budgets.map((r) => ({ label: r.status, value: r._count._all })),
    requests: requests.map((r) => ({ label: r.status, value: r._count._all })),
    months: months.map(monthLabel),
    contributions: bucket(contributions.map((c) => ({ at: c.paidAt, v: num(c.amount) })), months).map((x) => x.value),
    income: bucket(income.map((c) => ({ at: c.receivedOn, v: num(c.amount) })), months).map((x) => x.value),
    disbursed: bucket(disbursements.map((c) => ({ at: c.paidAt, v: num(c.amount) })), months).map((x) => x.value),
  };
}

async function systemData() {
  const now = new Date();
  const since14 = new Date(now.getTime() - 14 * DAY);
  const since7 = new Date(now.getTime() - 7 * DAY);
  const [users, seats, audits, failedMsgs, failedNotes, locked, neverSignedIn, recent] = await Promise.all([
    prisma.user.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.roleAssignment.groupBy({ by: ['role'], where: { role: { in: [...OFFICES] }, ...activeWhere() }, _count: { _all: true } }),
    prisma.auditLog.findMany({ where: { createdAt: { gte: since14 } }, select: { createdAt: true, action: true }, take: 5000 }),
    prisma.messageDelivery.count({ where: { status: 'FAILED', createdAt: { gte: since7 } } }),
    prisma.notification.count({ where: { status: 'FAILED', createdAt: { gte: since7 } } }),
    prisma.user.count({ where: { lockedUntil: { gt: now } } }),
    prisma.user.count({ where: { status: 'ACTIVE', mustChangePassword: true, lastLoginAt: null } }),
    prisma.user.findMany({ where: { lastLoginAt: { not: null } }, orderBy: { lastLoginAt: 'desc' }, take: 5, select: { fullName: true, lastLoginAt: true } }),
  ]);
  const used = new Map(seats.map((s) => [s.role, s._count._all]));
  const days = Array.from({ length: 14 }, (_, i) => dayKey(new Date(now.getTime() - (13 - i) * DAY)));
  const topActions = new Map<string, number>();
  for (const a of audits) topActions.set(a.action, (topActions.get(a.action) ?? 0) + 1);
  return {
    accounts: users.reduce((t, u) => t + u._count._all, 0),
    byStatus: users.map((u) => ({ label: u.status, value: u._count._all })),
    seats: OFFICES.map((role) => ({ role, used: used.get(role) ?? 0, max: ROLE_LIMIT })),
    activity: days.map((d) => ({ label: d.slice(8), value: audits.filter((a) => dayKey(a.createdAt) === d).length })),
    topActions: [...topActions.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([label, value]) => ({ label, value })),
    failedMessages: failedMsgs + failedNotes, locked, neverSignedIn,
    recentSignIns: recent.map((r) => ({ name: r.fullName, at: r.lastLoginAt })),
    channels: { email: channels.email, sms: channels.sms, smsSandbox },
    mpesaEnv: process.env.ECO_MPESA_ENV ?? 'sandbox',
  };
}

overviewRoutes.get('/',
  authenticate,
  requireRole('SYSTEM_ADMIN', 'CHURCH_ADMIN', 'CHURCH_CLERK', 'TREASURER', 'DEPARTMENT_LEADER', 'COMMITTEE_MEMBER', 'BOARD_MEMBER'),
  async (_req, res) => {
    const u = res.locals.user;
    const months = lastMonths(6);
    const since = new Date(`${months[0]}-01T00:00:00+03:00`);
    const monthStart = new Date(`${months[months.length - 1]}-01T00:00:00+03:00`);
    const officer = has(u, 'CHURCH_ADMIN', 'CHURCH_CLERK');
    const [membership, cells, governance, finance, system] = await Promise.all([
      officer ? membershipData(months, since) : null,
      officer ? cellsData(monthStart) : null,
      has(u, 'CHURCH_ADMIN', 'CHURCH_CLERK', 'DEPARTMENT_LEADER', 'COMMITTEE_MEMBER', 'BOARD_MEMBER') ? governanceData(months, since, officer) : null,
      has(u, 'CHURCH_ADMIN', 'TREASURER') ? financeData(months, since) : null,
      has(u, 'SYSTEM_ADMIN') ? systemData() : null,
    ]);
    res.json({ name: u.fullName, roles: u.roles.map((r: { role: string }) => r.role), membership, cells, governance, finance, system, generatedAt: new Date().toISOString() });
  });