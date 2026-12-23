import PDFDocument from 'pdfkit';
import { Router, type Response } from 'express';
import type { MemberStatus } from '../../generated/prisma';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { inviteState } from '../../lib/invite';
import { nameKey } from '../../lib/unique';
import { nice, todayNairobi } from '../../lib/guards';
import { drawTable } from '../../lib/pdfTable';
import { authenticate, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';

// Mounted BEFORE the main member and prayer cell routers so these paths win.
export const memberExtras = Router();
export const cellExtras = Router();
const guard = [authenticate, requireRole('CHURCH_CLERK')];
const OUT: MemberStatus[] = ['TRANSFERRED', 'DECEASED'];
const iso = (d?: Date | null) => (d ? d.toISOString().slice(0, 10) : '');
const nairobi = (d?: Date | null) => (d ? d.toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' }) : '');
const PORTAL: Record<string, string> = { NONE: 'Not invited', INVITED: 'Invited', EXPIRED: 'Expired', ACTIVATED: 'Activated', BLOCKED: 'Blocked' };

// ------------------------------------------------------------------ PDF registers
type Col = [string, number];
function pdfTable(res: Response, file: string, title: string, sub: string[], cols: Col[], rows: string[][], note: string) {
  const doc = new PDFDocument({ size: 'A4', margins: { top: 40, left: 36, right: 36, bottom: 130 }, bufferPages: true });
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${file}"` });
  doc.pipe(res);
  doc.font('Helvetica-Bold').fontSize(14).fillColor('#102a43').text(title);
  doc.font('Helvetica').fontSize(9).moveDown(0.3);
  for (const s of sub) doc.text(s);
  doc.moveDown(0.8);
  if (!rows.length) doc.fontSize(10).text('No records in this register.');
  else drawTable(doc, cols.map(([name, width]) => ({ title: name, width })), rows);
  const { count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 90;
    doc.font('Helvetica').fontSize(8).fillColor('#52606d')
      .text(`${note}`, 36, doc.page.height - 118, { lineBreak: false });
  }
  doc.end();
}

memberExtras.get('/export', ...guard, async (req, res) => {
  const scope = ['current', 'transferred', 'deceased', 'all'].includes(String(req.query.scope)) ? String(req.query.scope) : 'current';
  const q = String(req.query.q ?? '').trim().toLowerCase();
  const f = { status: String(req.query.status ?? ''), cell: String(req.query.cell ?? ''), gender: String(req.query.gender ?? ''), invite: String(req.query.invite ?? '') };
  const where = scope === 'transferred' ? { status: 'TRANSFERRED' as MemberStatus } : scope === 'deceased' ? { status: 'DECEASED' as MemberStatus }
    : scope === 'current' ? { status: { notIn: OUT } } : {};

  const all = await prisma.member.findMany({
    where, orderBy: { fullName: 'asc' },
    include: {
      cells: { where: { leftAt: null }, include: { cell: true } },
      user: { select: { status: true, inviteExpiry: true } },
      history: { orderBy: { createdAt: 'desc' }, take: 1 },
    },
  });
  const rows = all.filter((m) =>
    (!q || `${m.fullName} ${m.phone ?? ''} ${m.email ?? ''} ${m.membershipNo}`.toLowerCase().includes(q))
    && (!f.status || m.status === f.status)
    && (!f.cell || (m.cells[0]?.cellId ?? 'none') === f.cell)
    && (!f.gender || (m.gender ?? 'none') === f.gender)
    && (!f.invite || inviteState(m.user) === f.invite));

  const counts = new Map((await prisma.member.groupBy({ by: ['status'], _count: { _all: true } })).map((g) => [g.status, g._count._all]));
  const total = [...counts].filter(([s]) => !OUT.includes(s)).reduce((n, [, c]) => n + c, 0);
  const today = new Date().toLocaleDateString('en-GB', { timeZone: 'Africa/Nairobi' });
  const filtered = !!(q || f.status || f.cell || f.gender || f.invite);
  const sub = [
    `Confidential. ${rows.length} record${rows.length === 1 ? '' : 's'}${filtered ? ' (filtered view)' : ''}, generated ${today}.`,
    `Total membership ${total}  |  Transferred ${counts.get('TRANSFERRED') ?? 0}  |  Deceased ${counts.get('DECEASED') ?? 0}`,
  ];
  await audit(res.locals.user.id, 'MEMBER_EXPORT', 'Member', undefined, { count: rows.length, scope, format: 'pdf' });

  if (scope === 'transferred') {
    const moves = await prisma.membershipTransfer.findMany({ where: { memberId: { in: rows.map((m) => m.id) }, direction: 'OUT' }, orderBy: { createdAt: 'desc' } });
    const to = new Map<string, (typeof moves)[number]>();
    for (const t of moves) if (t.memberId && !to.has(t.memberId)) to.set(t.memberId, t);
    return pdfTable(res, 'members-transferred.pdf', 'Crater SDA Church - Transferred members register', sub,
      [['Member No', 66], ['Name', 88], ['Phone', 70], ['Gender', 48], ['Transferred on', 60], ['Moved to', 70], ['Letter no', 66], ['Reason', 55]],
      rows.map((m) => { const t = to.get(m.id); return [m.membershipNo, m.fullName, m.phone ?? '', m.gender ?? '', nairobi(m.history[0]?.createdAt), t?.otherChurch ?? '', t?.letterNo ?? '', m.history[0]?.reason ?? t?.reason ?? '']; }),
      'Transferred members register');
  }
  if (scope === 'deceased') {
    const age = (dob: Date | null, at: Date | null) => (dob && at ? String(Math.floor((+at - +dob) / (365.25 * 864e5))) : '');
    return pdfTable(res, 'members-deceased.pdf', 'Crater SDA Church - Deceased members register', sub,
      [['Member No', 66], ['Name', 91], ['Gender', 48], ['Age', 28], ['Recorded on', 60], ['Next of kin', 80], ['Kin phone', 72], ['Notes', 78]],
      rows.map((m) => [m.membershipNo, m.fullName, m.gender ?? '', age(m.dateOfBirth, m.history[0]?.createdAt ?? null), nairobi(m.history[0]?.createdAt), m.nextOfKinName ?? '', m.nextOfKinPhone ?? '', m.history[0]?.reason ?? '']),
      'Deceased members register - handle with care');
  }
  pdfTable(res, scope === 'all' ? 'members-all.pdf' : 'members.pdf', `Crater SDA Church - ${scope === 'all' ? 'Complete member records' : 'Membership register'}`, sub,
    [['Member No', 66], ['Name', 100], ['Phone', 72], ['Gender', 48], ['Status', 50], ['Joined', 60], ['Prayer cell', 74], ['Portal', 50]],
    rows.map((m) => [m.membershipNo, m.fullName, m.phone ?? '', m.gender ?? '', nice(m.status), iso(m.joinedOn), m.cells[0]?.cell.name ?? 'None', PORTAL[inviteState(m.user)] ?? '']),
    'Confidential');
});

// ------------------------------------------------------------------ duplicates audit (clean up data that pre-dates the rules)
memberExtras.get('/duplicates', ...guard, async (_req, res) => {
  const ms = await prisma.member.findMany({ select: { id: true, membershipNo: true, fullName: true, phone: true, email: true, status: true } });
  const group = (keyOf: (m: (typeof ms)[number]) => string | null) => {
    const map = new Map<string, typeof ms>();
    for (const m of ms) { const k = keyOf(m); if (k) map.set(k, [...(map.get(k) ?? []), m]); }
    return [...map].filter(([, v]) => v.length > 1).map(([key, members]) => ({ key, members }));
  };
  res.json({
    phone: group((m) => m.phone),
    email: group((m) => m.email?.toLowerCase() ?? null),
    name: group((m) => nameKey(m.fullName) || null),
  });
});

// ------------------------------------------------------------------ celebrations
memberExtras.get('/celebrations', ...guard, async (req, res) => {
  const days = Math.min(90, Math.max(1, Number(req.query.days) || 30));
  const [ty, tm, td] = todayNairobi().split('-').map(Number);
  const base = Date.UTC(ty, tm - 1, td);
  const upcoming = (d: Date) => {
    for (const y of [ty, ty + 1]) {
      const dim = new Date(Date.UTC(y, d.getUTCMonth() + 1, 0)).getUTCDate();
      const t = Date.UTC(y, d.getUTCMonth(), Math.min(d.getUTCDate(), dim));
      if (t >= base) return { t, years: y - d.getUTCFullYear() };
    }
    return null;
  };
  const ms = await prisma.member.findMany({ where: { status: 'ACTIVE' }, select: { id: true, fullName: true, phone: true, dateOfBirth: true, baptismDate: true, joinedOn: true } });
  const pick = (key: 'dateOfBirth' | 'baptismDate' | 'joinedOn') => ms.flatMap((m) => {
    const d = m[key];
    const n = d ? upcoming(d) : null;
    if (!n || n.years < 1) return [];
    const away = Math.round((n.t - base) / 864e5);
    return away > days ? [] : [{ id: m.id, name: m.fullName, phone: m.phone, on: new Date(n.t).toISOString(), daysAway: away, years: n.years }];
  }).sort((a, b) => a.daysAway - b.daysAway || a.name.localeCompare(b.name));
  res.json({ days, birthdays: pick('dateOfBirth'), baptisms: pick('baptismDate'), anniversaries: pick('joinedOn') });
});

// ------------------------------------------------------------------ households and heads
memberExtras.get('/households', ...guard, async (_req, res) => {
  const rows = await prisma.household.findMany({
    orderBy: { name: 'asc' },
    include: { members: { orderBy: { fullName: 'asc' }, select: { id: true, membershipNo: true, fullName: true, gender: true, phone: true, status: true, dateOfBirth: true } } },
  });
  const now = Date.now();
  res.json(rows.map((h) => ({
    id: h.id, name: h.name, headId: h.headId,
    members: h.members.map(({ dateOfBirth, ...m }) => ({ ...m, minor: !!dateOfBirth && now - +dateOfBirth < 18 * 365.25 * 864e5 })),
  })));
});

memberExtras.post('/households/:id/head', ...guard, async (req, res) => {
  const id = String(req.params.id);
  const memberId = String(req.body?.memberId ?? '');
  if (memberId) {
    const m = await prisma.member.findFirst({ where: { id: memberId, householdId: id } });
    if (!m) throw new HttpError(400, 'The head must be a member of this household');
    if (OUT.includes(m.status)) throw new HttpError(400, 'A transferred or deceased member cannot be head of household');
  }
  await prisma.household.update({ where: { id }, data: { headId: memberId || null } });
  await audit(res.locals.user.id, 'HOUSEHOLD_HEAD', 'Household', id, { memberId: memberId || null });
  res.json({ ok: true });
});

// ------------------------------------------------------------------ prayer cell size limit
const LIMIT_KEY = 'CELL_MAX_SIZE';
cellExtras.get('/limit', ...guard, async (_req, res) => {
  const s = await prisma.setting.findUnique({ where: { key: LIMIT_KEY } });
  res.json({ max: Number(s?.value) || 30 });
});
cellExtras.post('/limit', ...guard, async (req, res) => {
  const n = Number(req.body?.max);
  if (!Number.isInteger(n) || n < 5 || n > 500) throw new HttpError(400, 'Choose a limit between 5 and 500');
  const by = res.locals.user.id;
  await prisma.setting.upsert({ where: { key: LIMIT_KEY }, create: { key: LIMIT_KEY, value: String(n), updatedById: by }, update: { value: String(n), updatedById: by } });
  await audit(by, 'CELL_LIMIT', 'Setting', LIMIT_KEY, { max: n });
  res.json({ max: n });
});