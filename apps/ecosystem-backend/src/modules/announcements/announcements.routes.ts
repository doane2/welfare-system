import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { HttpError } from '../../middleware/errorHandler';
import { dateOnly, opt, signedIn, text } from '../../lib/guards';
import { messageMember } from '../../services/messenger';

export const announcementRoutes = Router();
announcementRoutes.use(...signedIn);
const isClerk = (u: any) => u.roles.some((r: any) => r.role === 'CHURCH_CLERK');

// Only the Clerk, the Pastor and the Communication and Deaconry leaders may post.
async function officeOf(u: any): Promise<string | null> {
  if (isClerk(u)) return 'Church Clerk';
  const now = new Date();
  if (u.memberId && await prisma.churchOffice.findFirst({ where: { memberId: u.memberId, office: 'PASTOR', revokedAt: null, startsAt: { lte: now }, OR: [{ endsAt: null }, { endsAt: { gt: now } }] } })) return 'Pastor';
  const ids = u.roles.filter((r: any) => r.role === 'DEPARTMENT_LEADER' && r.departmentId).map((r: any) => r.departmentId);
  const names = (await prisma.department.findMany({ where: { id: { in: ids }, archivedAt: null }, select: { name: true } })).map((d) => d.name);
  if (names.some((n) => /communication/i.test(n))) return 'Communication Leader';
  if (names.some((n) => /deacon/i.test(n))) return 'Deaconry Leader';
  return null;
}

async function scopeOf(u: any) {
  const cells = await prisma.cellMembership.findMany({ where: { memberId: u.memberId ?? '', leftAt: null } });
  const depts = await prisma.departmentMember.findMany({ where: { memberId: u.memberId ?? '', leftAt: null } });
  return {
    cellIds: [...cells.map((c) => c.cellId), ...u.roles.map((r: any) => r.cellId).filter(Boolean)] as string[],
    deptIds: [...depts.map((d) => d.departmentId), ...u.roles.map((r: any) => r.departmentId).filter(Boolean)] as string[],
  };
}
const isLive = (a: any) => !a.archivedAt && !!a.publishedAt && a.publishedAt <= new Date() && (!a.expiresAt || a.expiresAt > new Date());

/** The announcement, if this person is allowed to read it. */
async function visible(u: any, id: string) {
  const a = await prisma.announcement.findUnique({ where: { id } });
  if (a) {
    if (isClerk(u) || (a.createdById === u.id && await officeOf(u))) return a;
    const s = await scopeOf(u);
    const inAudience = (!a.cellId && !a.departmentId) || (!!a.cellId && s.cellIds.includes(a.cellId)) || (!!a.departmentId && s.deptIds.includes(a.departmentId));
    if (inAudience && isLive(a)) return a;
  }
  throw new HttpError(404, 'Announcement not found');
}
async function owned(u: any, id: string) {
  const a = await prisma.announcement.findUnique({ where: { id } });
  if (!a) throw new HttpError(404, 'Announcement not found');
  if (!isClerk(u) && !(a.createdById === u.id && await officeOf(u))) throw new HttpError(403, 'Not allowed');
  return a;
}

/** Sends notifications exactly once, when an announcement goes live. */
async function release(id: string) {
  const a = await prisma.announcement.findUnique({ where: { id } });
  if (!a || !isLive(a)) return;
  const claimed = await prisma.announcement.updateMany({ where: { id, notifiedAt: null }, data: { notifiedAt: new Date() } });
  if (!claimed.count) return;
  const memberIds: string[] | null = a.cellId
    ? (await prisma.cellMembership.findMany({ where: { cellId: a.cellId, leftAt: null } })).map((m) => m.memberId)
    : a.departmentId ? (await prisma.departmentMember.findMany({ where: { departmentId: a.departmentId, leftAt: null } })).map((m) => m.memberId) : null;
  const users = await prisma.user.findMany({ where: { status: 'ACTIVE', id: { not: a.createdById }, ...(memberIds ? { memberId: { in: memberIds } } : {}) }, select: { id: true, member: { select: { language: true } } } });
  await prisma.notification.createMany({ data: users.map((x) => {
    const sw = x.member?.language === 'sw';
    return { userId: x.id, title: `${a.urgent ? (sw ? 'Dharura: ' : 'Urgent: ') : ''}${(sw && a.titleSw) || a.title}`, body: ((sw && a.bodySw) || a.body).slice(0, 160), status: 'SENT' as const, sentAt: new Date() };
  }) });
  if (!a.urgent) return;
  const members = await prisma.member.findMany({ where: { status: 'ACTIVE', phone: { not: null }, ...(memberIds ? { id: { in: memberIds } } : {}) }, select: { id: true, language: true } });
  for (const m of members) {
    const body = m.language === 'sw' ? `Crater SDA dharura: ${a.titleSw || a.title}. Fungua tovuti ya kanisa kwa maelezo.` : `Crater SDA urgent: ${a.title}. Open the church portal for details.`;
    await messageMember(m.id, 'announcement', {}, { text: body, subject: a.title, related: ['Announcement', a.id] }).catch(() => null);
  }
}

// Publishes scheduled announcements within a minute of their time.
async function releaseDue() {
  const due = await prisma.announcement.findMany({ where: { notifiedAt: null, archivedAt: null, publishedAt: { lte: new Date() } }, select: { id: true }, take: 20 });
  for (const a of due) await release(a.id);
}
if (process.env.ECO_JOBS !== 'off') setInterval(() => releaseDue().catch((e) => console.error('[announcements]', e.message)), 60_000).unref();

announcementRoutes.get('/', async (_req, res) => {
  const u = res.locals.user, office = await officeOf(u), s = await scopeOf(u);
  const audience = { OR: [{ cellId: null, departmentId: null }, { cellId: { in: s.cellIds } }, { departmentId: { in: s.deptIds } }] };
  const rows = await prisma.announcement.findMany({
    where: isClerk(u) ? {} : { OR: [{ ...audience, publishedAt: { lte: new Date() } }, ...(office ? [{ createdById: u.id }] : [])] },
    orderBy: [{ pinned: 'desc' }, { publishedAt: 'desc' }], take: 100,
  });
  const ids = rows.map((a) => a.id);
  const reads = await prisma.announcementRead.findMany({ where: { announcementId: { in: ids } } });
  const files = await prisma.document.findMany({ where: { entity: 'Announcement', entityId: { in: ids } }, select: { id: true, entityId: true, title: true, mimeType: true }, orderBy: { createdAt: 'asc' } });
  const going = await prisma.user.findMany({ where: { id: { in: reads.filter((r) => r.rsvp === 'YES').map((r) => r.userId) } }, select: { id: true, fullName: true } });
  const names = new Map(going.map((x) => [x.id, x.fullName]));
  const items = rows.map((a) => {
    const canManage = isClerk(u) || (!!office && a.createdById === u.id);
    const r = reads.filter((x) => x.announcementId === a.id);
    return {
      ...a, canManage, live: isLive(a), state: !a.publishedAt ? 'Draft' : a.publishedAt > new Date() ? 'Scheduled' : a.expiresAt && a.expiresAt <= new Date() ? 'Expired' : '',
      files: files.filter((f) => f.entityId === a.id), myRsvp: r.find((x) => x.userId === u.id)?.rsvp ?? null,
      stats: canManage ? { seen: r.length, yes: r.filter((x) => x.rsvp === 'YES').length, no: r.filter((x) => x.rsvp === 'NO').length, attending: r.filter((x) => x.rsvp === 'YES').map((x) => names.get(x.userId) ?? 'Unknown') } : null,
    };
  }).filter((a) => a.live || a.canManage);
  const targets = office ? {
    cells: await prisma.prayerCell.findMany({ where: { status: 'ACTIVE' }, select: { id: true, name: true } }),
    departments: await prisma.department.findMany({ where: { archivedAt: null }, select: { id: true, name: true } }),
  } : null;
  res.json({ office, targets, items });
});

function fields(b: any, current?: { publishedAt: Date | null }) {
  const [kind, id] = String(b.audience ?? 'all').split(':');
  let publishedAt = current?.publishedAt ?? null;
  if (!publishedAt || publishedAt > new Date()) {
    if (b.mode === 'draft') publishedAt = null;
    else if (b.mode === 'schedule') {
      publishedAt = new Date(`${String(b.publishAt ?? '').slice(0, 16)}:00+03:00`);
      if (Number.isNaN(+publishedAt) || publishedAt <= new Date()) throw new HttpError(400, 'Choose a publishing time in the future');
    } else publishedAt = new Date();
  }
  if (b.expiresAt) dateOnly(b.expiresAt, 'Expiry date');
  const expiresAt = b.expiresAt ? new Date(`${String(b.expiresAt).slice(0, 10)}T23:59:00+03:00`) : null;
  if (expiresAt && publishedAt && expiresAt <= publishedAt) throw new HttpError(400, 'The expiry date must be after publishing');
  return {
    title: text(b.title, 'Title', 160), body: text(b.body, 'Message', 4000), titleSw: opt(b.titleSw, 160), bodySw: opt(b.bodySw, 4000),
    urgent: !!b.urgent, pinned: !!b.pinned, rsvpEnabled: !!b.rsvpEnabled, publishedAt, expiresAt,
    cellId: kind === 'cell' ? id : null, departmentId: kind === 'dept' ? id : null,
  };
}

announcementRoutes.post('/', async (req, res) => {
  const u = res.locals.user, office = await officeOf(u);
  if (!office) throw new HttpError(403, 'You cannot post announcements');
  const member = u.memberId ? await prisma.member.findUnique({ where: { id: u.memberId } }) : null;
  const a = await prisma.announcement.create({ data: { ...fields(req.body ?? {}), createdById: u.id, authorOffice: office, authorName: member?.fullName ?? u.fullName } });
  await audit(u.id, 'ANNOUNCEMENT_CREATE', 'Announcement', a.id);
  release(a.id).catch((e) => console.error('[announcements]', e.message));
  res.status(201).json({ id: a.id });
});
announcementRoutes.post('/:id/edit', async (req, res) => {
  const u = res.locals.user, a = await owned(u, String(req.params.id));
  await prisma.announcement.update({ where: { id: a.id }, data: { ...fields(req.body ?? {}, a), editedAt: a.notifiedAt ? new Date() : null } });
  await audit(u.id, 'ANNOUNCEMENT_EDIT', 'Announcement', a.id, { previousTitle: a.title, previousBody: a.body });
  release(a.id).catch((e) => console.error('[announcements]', e.message));
  res.json({ id: a.id });
});
announcementRoutes.post('/:id/archive', async (req, res) => {
  const u = res.locals.user, a = await owned(u, String(req.params.id));
  await prisma.announcement.update({ where: { id: a.id }, data: { archivedAt: req.body?.archived ? new Date() : null } });
  await audit(u.id, req.body?.archived ? 'ANNOUNCEMENT_ARCHIVE' : 'ANNOUNCEMENT_RESTORE', 'Announcement', a.id);
  res.json({ ok: true });
});
announcementRoutes.post('/:id/delete', async (req, res) => {
  const u = res.locals.user, a = await owned(u, String(req.params.id));
  await audit(u.id, 'ANNOUNCEMENT_DELETE', 'Announcement', a.id, { title: a.title, body: a.body });
  await prisma.$transaction([
    prisma.document.deleteMany({ where: { entity: 'Announcement', entityId: a.id } }),
    prisma.announcementRead.deleteMany({ where: { announcementId: a.id } }),
    prisma.announcement.delete({ where: { id: a.id } }),
  ]);
  res.json({ ok: true });
});

// ----- seen and attendance -----
announcementRoutes.post('/:id/seen', async (req, res) => {
  const u = res.locals.user, a = await visible(u, String(req.params.id));
  if (isLive(a) && a.createdById !== u.id) await prisma.announcementRead.createMany({ data: [{ announcementId: a.id, userId: u.id }], skipDuplicates: true });
  res.json({ ok: true });
});
announcementRoutes.post('/:id/rsvp', async (req, res) => {
  const u = res.locals.user, a = await visible(u, String(req.params.id));
  const rsvp = req.body?.answer === 'YES' ? 'YES' : 'NO';
  if (!a.rsvpEnabled || !isLive(a)) throw new HttpError(409, 'Replies are not open for this announcement');
  await prisma.announcementRead.upsert({ where: { announcementId_userId: { announcementId: a.id, userId: u.id } }, create: { announcementId: a.id, userId: u.id, rsvp }, update: { rsvp } });
  res.json({ ok: true });
});

// ----- attachments, kept in the Document table -----
const MAGIC: Record<string, string> = { 'application/pdf': '25504446', 'image/png': '89504e47', 'image/jpeg': 'ffd8ff' };
announcementRoutes.post('/:id/files', async (req, res) => {
  const u = res.locals.user, a = await owned(u, String(req.params.id)), b = req.body ?? {};
  const data = new Uint8Array(Buffer.from(String(b.data ?? ''), 'base64'));
  const magic = MAGIC[String(b.mimeType)];
  if (!magic || data.length > 2_500_000 || !Buffer.from(data.slice(0, 4)).toString('hex').startsWith(magic)) throw new HttpError(400, 'Use a PDF, PNG or JPEG file under 2.5 MB');
  if (await prisma.document.count({ where: { entity: 'Announcement', entityId: a.id } }) >= 3) throw new HttpError(409, 'Up to 3 files per announcement');
  await prisma.document.create({ data: { title: String(b.name ?? 'attachment').slice(0, 120), entity: 'Announcement', entityId: a.id, fileKey: 'database', data, mimeType: b.mimeType, sizeBytes: data.length, uploadedById: u.id } });
  res.status(201).json({ ok: true });
});
const fileOf = async (id: string) => {
  const d = await prisma.document.findFirst({ where: { id, entity: 'Announcement' } });
  if (!d?.data || !d.entityId) throw new HttpError(404, 'File not found');
  return d;
};
announcementRoutes.get('/files/:fileId', async (req, res) => {
  const d = await fileOf(String(req.params.fileId));
  await visible(res.locals.user, d.entityId!);
  res.locals.raw = true;
  res.attachment(d.title).type(d.mimeType).send(Buffer.from(d.data!));
});
announcementRoutes.post('/files/:fileId/delete', async (req, res) => {
  const d = await fileOf(String(req.params.fileId));
  await owned(res.locals.user, d.entityId!);
  await prisma.document.delete({ where: { id: d.id } });
  res.json({ ok: true });
});

// ----- the bell -----
announcementRoutes.get('/inbox/list', async (_req, res) => {
  const where = { userId: res.locals.user.id, channel: 'IN_APP' as const };
  res.json({ unread: await prisma.notification.count({ where: { ...where, readAt: null } }), items: await prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, take: 12 }) });
});
announcementRoutes.post('/inbox/read', async (_req, res) => {
  await prisma.notification.updateMany({ where: { userId: res.locals.user.id, channel: 'IN_APP', readAt: null }, data: { readAt: new Date() } });
  res.json({ ok: true });
});