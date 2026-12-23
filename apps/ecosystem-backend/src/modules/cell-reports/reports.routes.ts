import { Router } from 'express';
import { randomBytes, createHmac } from 'crypto';
import bcrypt from 'bcrypt';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { env } from '../../config/env';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { drawTable } from '../../lib/pdfTable';
import { verifyUrl } from '../../lib/verify';
import { authenticate, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';
import { notify } from '../../services/notify';
import { cleanEmail } from '../auth/auth.validator';

export const reportRoutes = Router();
const anyone = [authenticate, requireRole('MEMBER', 'CELL_LEADER', 'CELL_SECRETARY')];
const officer = [authenticate, requireRole('CELL_LEADER', 'CELL_SECRETARY')];
const holds = (user: any, cellId: string) => user.roles.some((r: any) => r.cellId === cellId && r.role.startsWith('CELL_'));

// Privacy: phone numbers are masked and each contributor gets a short keyed hash, so the same person can be recognised without being identified.
const last9 = (p: string) => p.replace(/\D/g, '').slice(-9);
const mask = (p: string) => { const d = p.replace(/\D/g, ''); return d ? `**** *** ${d.slice(-3)}` : ''; };
const tagOf = (who: string) => createHmac('sha256', env.jwtSecret).update(who).digest('hex').slice(0, 8).toUpperCase();

async function myCellIds(user: any) {
  const rows = user.memberId
    ? await prisma.cellMembership.findMany({ where: { memberId: user.memberId, leftAt: null } }) : [];
  return [...rows.map((r) => r.cellId), ...user.roles.filter((r: any) => r.cellId).map((r: any) => r.cellId as string)];
}

async function snapshot(cellId: string, from: string, to: string, harambeeId?: string) {
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (!day.test(from) || !day.test(to) || from > to) throw new HttpError(400, 'Choose a valid period');
  const cell = await prisma.prayerCell.findUniqueOrThrow({ where: { id: cellId } });
  const rows = await prisma.cellContribution.findMany({
    where: { cellId, harambeeId, status: 'POSTED', paidAt: { gte: new Date(`${from}T00:00:00+03:00`), lte: new Date(`${to}T23:59:59.999+03:00`) } },
    include: {
      harambee: true, member: { select: { fullName: true, phone: true } },
      transaction: { select: { transactionCode: true, msisdn: true } },
    },
    orderBy: { paidAt: 'asc' },
  });
  const entries = rows.map((r) => {
    const phone = r.transaction?.msisdn ?? r.payerPhone ?? r.member?.phone ?? '';
    return {
      memberId: r.memberId, name: r.member?.fullName ?? r.contributorName ?? 'Not stated',
      tag: tagOf(r.memberId ?? (last9(phone) || r.contributorName || r.receiptNo)), phone: mask(phone),
      code: r.mpesaCode ?? r.transaction?.transactionCode ?? r.method,
      date: r.paidAt.toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' }),
      receipt: r.receiptNo, amount: Number(r.amount), purpose: r.harambee?.title ?? 'General', harambeeId: r.harambeeId,
    };
  });
  const totals: Record<string, number> = {};
  for (const e of entries) totals[e.purpose] = (totals[e.purpose] ?? 0) + Math.round(e.amount * 100);

  // Progress of every harambee that appears in this report, as at the time of the report.
  const ids = [...new Set(entries.map((e) => e.harambeeId).filter((x): x is string => !!x))];
  if (harambeeId && !ids.includes(harambeeId)) ids.push(harambeeId);
  const harambees = [];
  for (const id of ids) {
    const h = await prisma.harambee.findUnique({ where: { id } });
    if (!h) continue;
    const agg = await prisma.cellContribution.aggregate({ where: { harambeeId: id, status: 'POSTED' }, _sum: { amount: true } });
    const raised = Number(agg._sum.amount ?? 0), target = Number(h.targetAmount);
    harambees.push({
      id, title: h.title, target, raised, balance: Math.max(0, Math.round((target - raised) * 100) / 100),
      pct: target ? Math.round((raised / target) * 100) : 0,
    });
  }
  return {
    cell: cell.name, from, to, entries, count: entries.length, harambees,
    total: Object.values(totals).reduce((a, b) => a + b, 0) / 100,
    byPurpose: Object.entries(totals).map(([label, c]) => ({ label, value: c / 100 })),
  };
}

function contributors(entries: any[], full: boolean) {
  const m = new Map<string, { name: string; tag: string; phone: string; cents: number; gifts: number }>();
  for (const e of entries) {
    const k = e.tag ?? e.memberId ?? e.name;
    const g = m.get(k) ?? { name: e.name ?? 'Member', tag: e.tag ?? '', phone: e.phone ?? '', cents: 0, gifts: 0 };
    g.cents += Math.round(Number(e.amount) * 100); g.gifts += 1;
    m.set(k, g);
  }
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name))
    .map((g) => ({ name: g.name, tag: g.tag, phone: g.phone, gifts: g.gifts, amount: full ? g.cents / 100 : null }));
}

async function readable(u: any, id: string) {
  const report = await prisma.cellReport.findUnique({ where: { id }, include: { harambee: { select: { title: true } } } });
  if (!report || report.status !== 'PUBLISHED' || !(await myCellIds(u)).includes(report.cellId))
    throw new HttpError(404, 'Report not found');
  return report;
}

reportRoutes.get('/', ...anyone, async (_req, res) => {
  res.json(await prisma.cellReport.findMany({
    where: { OR: [
      { status: 'PUBLISHED', cellId: { in: await myCellIds(res.locals.user) } },
      { status: 'DRAFT', cellId: { in: res.locals.user.roles.filter((r: any) => r.cellId && r.role.startsWith('CELL_')).map((r: any) => r.cellId) } },
    ] },
    select: {
      id: true, status: true, type: true, harambeeId: true, reportNo: true, cellId: true, periodStart: true, periodEnd: true,
      publishedAt: true, cell: { select: { name: true } }, harambee: { select: { title: true } },
    },
    orderBy: { publishedAt: 'desc' },
  }));
});

// What a member sees: totals, harambee balance and who gave, with amounts and phones hidden. Their own gifts are shown in full.
reportRoutes.get('/:id/view', ...anyone, async (req, res) => {
  const u = res.locals.user;
  const report = await readable(u, String(req.params.id));
  const s = report.snapshot as any;
  const full = holds(u, report.cellId);
  const entries = (s.entries ?? []) as any[];
  res.json({
    id: report.id, reportNo: report.reportNo, version: report.version, type: report.type, cell: s.cell,
    harambee: report.harambee?.title ?? null, from: s.from, to: s.to, publishedAt: report.publishedAt,
    total: s.total, count: s.count, harambees: s.harambees ?? [], byPurpose: s.byPurpose ?? [],
    contributors: contributors(entries, full), full,
    mine: entries.filter((e) => u.memberId && e.memberId === u.memberId)
      .map((e) => ({ date: e.date, receipt: e.receipt, code: e.code, purpose: e.purpose, amount: e.amount })),
  });
});

reportRoutes.post('/:cellId/:action', ...officer, async (req, res) => {
  const { cellId, action } = req.params as Record<string, string>;
  const user = res.locals.user;
  if (!holds(user, cellId)) throw new HttpError(403, 'Not your cell');
  const { from, to } = req.body ?? {};
  const type = (['WEEKLY', 'MONTHLY', 'HARAMBEE', 'CUSTOM'] as const).find((t) => t === req.body?.type) ?? 'CUSTOM';
  const harambeeId = type === 'HARAMBEE' ? String(req.body?.harambeeId ?? '') : undefined;
  if (harambeeId === '') throw new HttpError(400, 'Choose a harambee');
  const data = await snapshot(cellId, String(from), String(to), harambeeId);
  if (action === 'preview') return void res.json({ ...data, entries: undefined });
  if (action !== 'publish' && action !== 'save') throw new HttpError(404, 'Unknown action');
  const report = await prisma.$transaction(async (db) => {
    const seq = await db.sequence.upsert({
      where: { key: 'REPORT' }, create: { key: 'REPORT', value: 1 }, update: { value: { increment: 1 } },
    });
    const period = { cellId, type, harambeeId, periodStart: new Date(data.from), periodEnd: new Date(data.to) };
    const version = 1 + await db.cellReport.count({ where: { ...period, harambeeId: harambeeId ?? null, status: { not: 'DRAFT' } } });
    const draftId = String(req.body?.draftId ?? '');
    const draft = draftId ? await db.cellReport.findFirst({ where: { id: draftId, cellId, status: 'DRAFT' } }) : null;
    if (draftId && !draft) throw new HttpError(409, 'That draft is no longer available');
    const publish = action === 'publish';
    const fields = {
      ...period, version, snapshot: { ...data, by: user.fullName }, status: publish ? 'PUBLISHED' as const : 'DRAFT' as const,
      publishedById: publish ? user.id : null, publishedAt: publish ? new Date() : null,
    };
    const created = draft ? await db.cellReport.update({ where: { id: draft.id }, data: fields }) : await db.cellReport.create({
      data: { ...fields, reportNo: `CSDA-RPT-${String(seq.value).padStart(5, '0')}`, verifyCode: randomBytes(12).toString('hex'), generatedById: user.id },
    });
    if (!publish) return created;
    const users = await db.user.findMany({ where: { member: { cells: { some: { cellId, leftAt: null } } } }, select: { id: true } });
    await db.notification.createMany({
      data: users.map((u) => ({ userId: u.id, title: 'New cell report', body: `${created.reportNo} for ${data.cell} is ready.` })),
    });
    await audit(user.id, 'REPORT_PUBLISH', 'CellReport', created.id, undefined, db);
    return created;
  });
  if (report.status === 'PUBLISHED') void (async () => {
    const members = await prisma.member.findMany({ where: { cells: { some: { cellId, leftAt: null } } }, select: { id: true, phone: true, email: true } });
    for (const m of members) {
      await notify(m, 'New prayer cell report', `Crater SDA: report ${report.reportNo} for ${data.cell} is ready in your portal.`, undefined, { respectPrefs: true, memberId: m.id })
        .catch((e) => console.error(e.message));
    }
  })().catch((e) => console.error(e.message));
  res.status(201).json({ id: report.id, reportNo: report.reportNo });
});

reportRoutes.post('/withdraw/report/:id', ...officer, async (req, res) => {
  const report = await prisma.cellReport.findUniqueOrThrow({ where: { id: String(req.params.id) } });
  const reason = String(req.body?.reason ?? '').trim();
  if (!holds(res.locals.user, report.cellId)) throw new HttpError(403, 'Not your cell');
  if (!reason || report.status === 'WITHDRAWN') throw new HttpError(400, 'A reason is required');
  await prisma.cellReport.update({
    where: { id: report.id },
    data: { status: 'WITHDRAWN', withdrawnById: res.locals.user.id, withdrawnAt: new Date(), withdrawReason: reason },
  });
  await audit(res.locals.user.id, 'REPORT_WITHDRAW', 'CellReport', report.id, { reason });
  res.json({ ok: true });
});

reportRoutes.get('/:id/pdf', ...anyone, async (req, res) => {
  const u = res.locals.user;
  const report = await readable(u, String(req.params.id));
  const s = report.snapshot as any;
  const full = holds(u, report.cellId);
  const entries = (s.entries ?? []) as any[];
  const own = entries.filter((e) => u.memberId && e.memberId === u.memberId);
  const kes = (n: number) => `KES ${Number(n ?? 0).toLocaleString()}`;
  const qr = await QRCode.toBuffer(verifyUrl(report.verifyCode), { margin: 1, width: 220 });
  Object.assign(res.locals, { qr, qrCaption: 'Scan to verify this report' });
  const doc = new PDFDocument({ size: 'A4', margins: { top: 50, left: 50, right: 50, bottom: 130 } });
  res.type('application/pdf').attachment(`${report.reportNo}.pdf`);
  doc.pipe(res);
  const heading = (s: string) => {
    if (doc.y > doc.page.height - 200) doc.addPage();
    doc.moveDown(0.4).font('Helvetica-Bold').fontSize(12).fillColor('#14324A').text(s).font('Helvetica').fontSize(10).moveDown(0.3);
  };
  doc.fillColor('#14324A').font('Helvetica-Bold').fontSize(16).text('Crater SDA Church').font('Helvetica').fontSize(13).text(`${s.cell} Prayer Cell`);
  doc.fontSize(10).text(`${report.reportNo} (version ${report.version}) | ${s.from} to ${s.to} | Published by ${s.by}`).moveDown();

  heading('Summary');
  drawTable(doc, [{ title: 'Purpose', width: 335 }, { title: 'Amount', width: 160, align: 'right' }],
    (s.byPurpose ?? []).map((p: any) => [p.label, kes(p.value)]), { total: ['Total received', kes(s.total)] });

  if ((s.harambees ?? []).length) {
    heading('Harambee progress');
    drawTable(doc, [
      { title: 'Harambee', width: 165 }, { title: 'Target', width: 90, align: 'right' }, { title: 'Raised', width: 90, align: 'right' },
      { title: 'Balance', width: 100, align: 'right' }, { title: '%', width: 50, align: 'right' },
    ], s.harambees.map((h: any) => [h.title, kes(h.target), kes(h.raised), kes(h.balance), `${h.pct}%`]));
  }

  const who = contributors(entries, full);
  heading(full ? 'Contributors' : 'Members who contributed');
  if (!who.length) doc.text('None recorded in this period.');
  else drawTable(doc, [
    { title: 'Member', width: 195 }, { title: 'Ref', width: 80 }, { title: 'Phone', width: 100 }, { title: 'Amount', width: 120, align: 'right' },
  ], who.map((g) => [g.name, g.tag, g.phone, g.amount === null ? 'KES ***' : kes(g.amount)]),
  { total: ['Total', '', '', kes(s.total)] });

  heading('Your contributions');
  if (!own.length) doc.text('None recorded in this period.');
  else drawTable(doc, [
    { title: 'Date', width: 90 }, { title: 'Receipt', width: 110 }, { title: 'Purpose', width: 175 }, { title: 'Amount', width: 120, align: 'right' },
  ], own.map((e) => [e.date, e.receipt, e.purpose, kes(e.amount)]),
  { total: ['Total', '', '', kes(own.reduce((t, e) => t + Math.round(Number(e.amount) * 100), 0) / 100)] });
  doc.end();
});

export const verifyRoutes = Router();
verifyRoutes.get('/:code', async (req, res) => {
  const r = await prisma.cellReport.findUnique({ where: { verifyCode: String(req.params.code) } });
  res.type('text').send(r
    ? `${r.reportNo}: ${r.status}. Total KES ${(r.snapshot as any).total}. Powered and Maintained by Doane BrightPath Digital`
    : 'No such report');
});

export const accountRoutes = Router();
accountRoutes.post('/:memberId', authenticate, requireRole('CHURCH_CLERK'), async (req, res) => {
  const email = cleanEmail(req.body?.email);
  const member = await prisma.member.findUniqueOrThrow({ where: { id: String(req.params.memberId) }, include: { user: true } });
  if (member.user) throw new HttpError(409, 'This member already has an account');
  const existing = await prisma.user.findUnique({ where: { email } });
  const last9p = (p: string | null) => (p ?? '').replace(/\D/g, '').slice(-9);
  if (existing && (existing.memberId || last9p(existing.phone) !== last9p(member.phone)))
    throw new HttpError(409, 'That email belongs to another person');
  const temporary = randomBytes(12).toString('base64url');
  const role = { create: { role: 'MEMBER' as const, assignedById: res.locals.user.id } };
  if (existing) await prisma.user.update({ where: { id: existing.id }, data: { memberId: member.id, roles: role } });
  else await prisma.user.create({
    data: {
      fullName: member.fullName, email, phone: member.phone!, memberId: member.id, status: 'ACTIVE',
      passwordHash: await bcrypt.hash(temporary, 12), roles: role,
    },
  });
  await audit(res.locals.user.id, 'MEMBER_ACCOUNT', 'Member', member.id);
  res.json({ temporaryPassword: existing ? null : temporary });
});