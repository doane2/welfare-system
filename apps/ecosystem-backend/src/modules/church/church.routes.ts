import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { authenticate, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';

export const churchRoutes = Router();
churchRoutes.use(authenticate, requireRole('CHURCH_ADMIN', 'CHURCH_CLERK', 'TREASURER', 'CELL_LEADER', 'CELL_SECRETARY', 'DEPARTMENT_LEADER', 'COMMITTEE_MEMBER', 'BOARD_MEMBER', 'MEMBER'));
const manages = (u: any) => u.roles.some((r: any) => ['CHURCH_CLERK', 'CHURCH_ADMIN'].includes(r.role));
const officer = (u: any) => { if (!manages(u)) throw new HttpError(403, 'Not allowed'); };
const text = (v: unknown, max = 200) => String(v ?? '').trim().slice(0, max);
const TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];

churchRoutes.get('/', async (_req, res) => {
  const u = res.locals.user, manage = manages(u), now = new Date();
  const me = u.memberId ? await prisma.member.findUnique({ where: { id: u.memberId }, include: { cells: { where: { leftAt: null }, include: { cell: true } }, departments: { where: { leftAt: null }, include: { department: true } } } }) : null;
  const cellIds = [...u.roles.map((r: any) => r.cellId), ...(me?.cells.map((c) => c.cellId) ?? [])].filter(Boolean);
  const deptIds = [...u.roles.map((r: any) => r.departmentId), ...(me?.departments.map((d) => d.departmentId) ?? [])].filter(Boolean);
  const announcements = await prisma.announcement.findMany({
    where: manage ? {} : { archivedAt: null, publishedAt: { lte: now }, AND: [
      { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
      { OR: [{ cellId: null, departmentId: null }, { cellId: { in: cellIds } }, { departmentId: { in: deptIds } }] },
    ] }, orderBy: { createdAt: 'desc' }, take: 50,
  });
  const documents = await prisma.document.findMany({ where: { entity: 'Library', ...(manage ? {} : { isConfidential: false }) }, select: { id: true, title: true, version: true, isConfidential: true, createdAt: true }, orderBy: { createdAt: 'desc' }, take: 200 });
  let admin = null;
  if (manage) {
    const members = await prisma.member.findMany({ select: { status: true, gender: true, createdAt: true } });
    const count = (xs: string[]) => Object.entries(xs.reduce<Record<string, number>>((t, x) => ({ ...t, [x]: (t[x] ?? 0) + 1 }), {})).map(([label, value]) => ({ label, value }));
    const cells = await prisma.prayerCell.findMany({ where: { status: 'ACTIVE' }, include: { memberships: { where: { leftAt: null }, select: { id: true } } } });
    const months = Array.from({ length: 12 }, (_, i) => new Date(now.getFullYear(), now.getMonth() - 11 + i, 1));
    admin = {
      total: members.length,
      status: count(members.map((m) => m.status)),
      gender: count(members.map((m) => m.gender ?? 'Not stated')),
      cellSizes: cells.map((c) => ({ label: c.name, value: c.memberships.length })),
      growth: months.map((d) => ({ label: d.toLocaleString('en-GB', { month: 'short' }), value: members.filter((m) => m.createdAt < new Date(d.getFullYear(), d.getMonth() + 1, 1)).length })),
      sms: count((await prisma.notification.findMany({ where: { channel: 'SMS' }, select: { status: true } })).map((n) => n.status)),
      cells: cells.map((c) => ({ id: c.id, name: c.name })),
      departments: await prisma.department.findMany({ where: { archivedAt: null }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    };
  }
  res.json({ manage, admin, announcements, documents, me: me && {
    fullName: me.fullName, membershipNo: me.membershipNo, status: me.status, phone: me.phone, email: me.email,
    nextOfKinName: me.nextOfKinName, nextOfKinPhone: me.nextOfKinPhone,
    cells: me.cells.map((c) => c.cell.name), departments: me.departments.map((d) => d.department.name),
  } });
});

// Members may change contact details only; name, status and login phone stay with the Clerk.
churchRoutes.post('/profile', async (req, res) => {
  const u = res.locals.user, b = req.body ?? {};
  if (!u.memberId) throw new HttpError(400, 'No member record is linked to this account');
  await prisma.member.update({ where: { id: u.memberId }, data: { email: text(b.email).toLowerCase() || null, nextOfKinName: text(b.nextOfKinName) || null, nextOfKinPhone: text(b.nextOfKinPhone, 20) || null } });
  await audit(u.id, 'PROFILE_UPDATE', 'Member', u.memberId);
  res.json({ ok: true });
});

churchRoutes.post('/documents', async (req, res) => {
  const u = res.locals.user, b = req.body ?? {};
  officer(u);
  const data = new Uint8Array(Buffer.from(String(b.data ?? ''), 'base64'));
  if (!TYPES.includes(b.mimeType) || !data.length || data.length > 2_500_000) throw new HttpError(400, 'Use a PDF, Word, PNG or JPEG file under 2.5 MB');
  const title = text(b.title, 160) || 'Untitled';
  const version = 1 + await prisma.document.count({ where: { entity: 'Library', title } });
  const d = await prisma.document.create({ data: { title, version, entity: 'Library', fileKey: 'database', data, mimeType: b.mimeType, sizeBytes: data.length, isConfidential: !!b.confidential, uploadedById: u.id } });
  await audit(u.id, 'LIBRARY_UPLOAD', 'Document', d.id);
  res.json({ id: d.id });
});
churchRoutes.get('/documents/:id', async (req, res) => {
  const d = await prisma.document.findFirst({ where: { id: String(req.params.id), entity: 'Library' } });
  if (!d?.data || (d.isConfidential && !manages(res.locals.user))) throw new HttpError(404, 'Not found');
  res.attachment(d.title).type(d.mimeType).send(Buffer.from(d.data));
});

churchRoutes.get('/archive', async (req, res) => {
  officer(res.locals.user);
  const has = { contains: text(req.query.q), mode: 'insensitive' as const };
  const [resolutions, meetings, agenda, terms] = await Promise.all([
    prisma.resolution.findMany({ where: { OR: [{ text: has }, { reference: has }] }, orderBy: { createdAt: 'desc' }, take: 30 }),
    prisma.meeting.findMany({ where: { status: 'CLOSED', OR: [{ title: has }, { minutesText: has }] }, orderBy: { startsAt: 'desc' }, take: 30 }),
    prisma.agendaItem.findMany({ where: { OR: [{ title: has }, { boardDecision: has }] }, orderBy: { createdAt: 'desc' }, take: 30 }),
    prisma.roleAssignment.findMany({ where: { committeeId: { not: null }, revokedAt: { not: null }, user: { fullName: has } }, include: { user: true, committee: true }, take: 30 }),
  ]);
  res.json([
    ...resolutions.map((r) => ({ id: r.id, kind: 'Resolution', title: `${r.reference}: ${r.text}`, at: r.createdAt })),
    ...meetings.map((m) => ({ id: m.id, kind: 'Meeting', title: m.title, at: m.startsAt })),
    ...agenda.map((a) => ({ id: a.id, kind: 'Agenda item', title: a.title, at: a.createdAt })),
    ...terms.map((t) => ({ id: t.id, kind: 'Past committee term', title: `${t.user.fullName}, ${t.committee?.name}`, at: t.startsAt })),
  ]);
});