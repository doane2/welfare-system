import { Router } from 'express';
import PDFDocument from 'pdfkit';
import { drawTable } from '../../lib/pdfTable';
import { tellMember } from '../../lib/inbox';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { HttpError } from '../../middleware/errorHandler';
import { dateOnly, has, iso, need, opt, signedIn, staff, text, todayNairobi } from '../../lib/guards';
import { activateAppointment } from './appointments';

export const nominationRoutes = Router();
nominationRoutes.use(...signedIn);
const clerk = staff('CHURCH_CLERK');
const VIEWERS = ['CHURCH_CLERK', 'CHURCH_ADMIN', 'BOARD_MEMBER'];
const OFFICES: Record<string, { label: string; needs: 'departmentId' | 'committeeId' | 'cellId' }> = {
  DEPARTMENT_LEADER: { label: 'Department leader', needs: 'departmentId' },
  DEPARTMENT_ASSISTANT: { label: 'Assistant department leader', needs: 'departmentId' },
  COMMITTEE_SEAT: { label: 'Committee seat', needs: 'committeeId' },
  CELL_LEADER: { label: 'Cell chairperson', needs: 'cellId' },
  CELL_SECRETARY: { label: 'Cell secretary', needs: 'cellId' },
};

async function targetNames(ns: { departmentId: string | null; committeeId: string | null; cellId: string | null }[]) {
  const pick = (k: 'departmentId' | 'committeeId' | 'cellId') => [...new Set(ns.map((n) => n[k]).filter(Boolean) as string[])];
  const q = async (model: any, ids: string[]) => (ids.length && model ? new Map<string, string>((await model.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((x: any) => [x.id, x.name])) : new Map<string, string>());
  const [d, c, p] = await Promise.all([q((prisma as any).department, pick('departmentId')), q((prisma as any).committee, pick('committeeId')), q(prisma.prayerCell, pick('cellId'))]);
  return { d, c, p };
}

nominationRoutes.get('/mine', async (_req, res) => {
  const memberId = res.locals.user.memberId;
  if (!memberId) return void res.json([]);
  const rows = await prisma.nomination.findMany({
    where: { nomineeMemberId: memberId, status: 'NOMINATED', cycle: { status: 'OPEN' } },
    include: { cycle: { select: { title: true, termStartsOn: true, termEndsOn: true } } },
  });
  const t = await targetNames(rows);
  res.json(rows.map((n) => ({
    id: n.id, cycle: n.cycle.title, office: OFFICES[n.officeType]?.label ?? n.officeType,
    target: t.d.get(n.departmentId ?? '') ?? t.c.get(n.committeeId ?? '') ?? t.p.get(n.cellId ?? '') ?? null,
    termStartsOn: iso(n.cycle.termStartsOn), termEndsOn: iso(n.cycle.termEndsOn),
  })));
});

nominationRoutes.get('/cycles', async (_req, res) => {
  need(res.locals.user, ...VIEWERS, 'PASTOR', 'ELDER');
  const cycles = await prisma.nominationCycle.findMany({ orderBy: { createdAt: 'desc' }, include: { nominations: { select: { status: true } } } });
  res.json(cycles.map((c) => {
    const by = (s: string) => c.nominations.filter((n) => n.status === s).length;
    return { ...c, termStartsOn: iso(c.termStartsOn), termEndsOn: iso(c.termEndsOn), counts: { total: c.nominations.length, nominated: by('NOMINATED'), accepted: by('ACCEPTED'), ratified: by('RATIFIED'), activated: by('ACTIVATED'), declined: by('DECLINED') + by('REJECTED') } };
  }));
});

nominationRoutes.post('/cycles', clerk, async (req, res) => {
  const b = req.body ?? {};
  const termStartsOn = dateOnly(b.termStartsOn, 'Term start'), termEndsOn = dateOnly(b.termEndsOn, 'Term end');
  if (termEndsOn <= termStartsOn) throw new HttpError(400, 'The term must end after it starts');
  const c = await prisma.nominationCycle.create({ data: { title: text(b.title, 'Title', 160), year: termStartsOn.getUTCFullYear(), termStartsOn, termEndsOn, createdById: res.locals.user.id } });
  await audit(res.locals.user.id, 'NOMINATION_CYCLE_CREATE', 'NominationCycle', c.id);
  res.status(201).json(c);
});

nominationRoutes.get('/cycles/:id', async (req, res) => {
  need(res.locals.user, ...VIEWERS);
  const c = await prisma.nominationCycle.findUnique({ where: { id: String(req.params.id) }, include: { nominations: { orderBy: { createdAt: 'asc' } } } });
  if (!c) throw new HttpError(404, 'Cycle not found');
  const who = new Map((await prisma.member.findMany({ where: { id: { in: c.nominations.map((n) => n.nomineeMemberId) } }, select: { id: true, fullName: true, membershipNo: true } })).map((m) => [m.id, m]));
  const t = await targetNames(c.nominations);
  const holders = await prisma.user.findMany({ where: { memberId: { in: c.nominations.map((x) => x.nomineeMemberId) } }, select: { memberId: true, roles: { where: { revokedAt: null, OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] }, select: { role: true } } } });
  res.json({
    ...c, termStartsOn: iso(c.termStartsOn), termEndsOn: iso(c.termEndsOn), canManage: has(res.locals.user, 'CHURCH_CLERK'),
    nominations: c.nominations.map((n) => ({ ...n, office: OFFICES[n.officeType]?.label ?? n.officeType, nominee: who.get(n.nomineeMemberId) ?? null, others: c.nominations.filter((x) => x.nomineeMemberId === n.nomineeMemberId && x.id !== n.id && !['DECLINED', 'REJECTED'].includes(x.status)).length, held: holders.find((h) => h.memberId === n.nomineeMemberId)?.roles.filter((x) => x.role !== 'MEMBER').length ?? 0, target: t.d.get(n.departmentId ?? '') ?? t.c.get(n.committeeId ?? '') ?? t.p.get(n.cellId ?? '') ?? null })),
  });
});

nominationRoutes.post('/cycles/:id/nominations', clerk, async (req, res) => {
  const b = req.body ?? {}, id = String(req.params.id);
  const office = OFFICES[String(b.officeType)];
  if (!office) throw new HttpError(400, 'Choose an office');
  const targetId = text(b[office.needs], 'The department, committee or cell', 80);
  const cycle = await prisma.nominationCycle.findUnique({ where: { id } });
  if (!cycle || cycle.status !== 'OPEN') throw new HttpError(409, 'This cycle is not open for nominations');
  const nominee = await prisma.member.findUnique({ where: { id: String(b.nomineeMemberId ?? '') } });
  if (!nominee || nominee.status !== 'ACTIVE') throw new HttpError(400, 'The nominee must be an active member');
  const clash = await prisma.nomination.findFirst({
    where: { cycleId: id, officeType: String(b.officeType), [office.needs]: targetId, nomineeMemberId: nominee.id, status: { notIn: ['DECLINED', 'REJECTED'] } },
  });
  if (clash) throw new HttpError(409, 'That member is already nominated for this office');
  const n = await prisma.nomination.create({
    data: { cycleId: id, officeType: String(b.officeType), [office.needs]: targetId, position: opt(b.position, 120), nomineeMemberId: nominee.id, note: opt(b.note, 500), nominatedById: res.locals.user.id },
  });
  await audit(res.locals.user.id, 'NOMINATION_CREATE', 'Nomination', n.id, { office: b.officeType });
  await tellMember(nominee.id, 'You have been nominated', 'Open Nominations to accept or decline.');
  res.status(201).json(n);
});

nominationRoutes.post('/nominations/:id/respond', async (req, res) => {
  const id = String(req.params.id), u = res.locals.user;
  const status = req.body?.response === 'ACCEPT' ? 'ACCEPTED' : req.body?.response === 'DECLINE' ? 'DECLINED' : null;
  if (!status) throw new HttpError(400, 'Choose accept or decline');
  const n = await prisma.nomination.findUnique({ where: { id } });
  if (!n) throw new HttpError(404, 'Nomination not found');
  if (!(has(u, 'CHURCH_CLERK') || (u.memberId && u.memberId === n.nomineeMemberId))) throw new HttpError(403, 'Not allowed');
  const { count } = await prisma.nomination.updateMany({ where: { id, status: 'NOMINATED' }, data: { status, decisionNote: opt(req.body?.note, 300) } });
  if (!count) throw new HttpError(409, 'This nomination has already been answered');
  await audit(u.id, `NOMINATION_${status}`, 'Nomination', id);
  res.json({ ok: true });
});

nominationRoutes.post('/nominations/:id/ratify', clerk, async (req, res) => {
  const id = String(req.params.id);
  const status = req.body?.decision === 'RATIFY' ? 'RATIFIED' : req.body?.decision === 'REJECT' ? 'REJECTED' : null;
  if (!status) throw new HttpError(400, 'Choose ratify or reject');
  const note = text(req.body?.note, 'The Board’s note', 500);
  const { count } = await prisma.nomination.updateMany({ where: { id, status: 'ACCEPTED' }, data: { status, decisionNote: note } });
  if (!count) throw new HttpError(409, 'Only an accepted nomination can be ratified or rejected');
  await audit(res.locals.user.id, `NOMINATION_${status}`, 'Nomination', id);
  res.json({ ok: true });
});

nominationRoutes.post('/cycles/:id/activate', clerk, async (req, res) => {
  const id = String(req.params.id), by = res.locals.user.id;
  const cycle = await prisma.nominationCycle.findUnique({ where: { id }, include: { nominations: { where: { status: 'RATIFIED' } } } });
  if (!cycle || cycle.status !== 'OPEN') throw new HttpError(409, 'This cycle cannot be activated');
  if (todayNairobi() < iso(cycle.termStartsOn)!) throw new HttpError(409, `Activation opens on the term start date (${iso(cycle.termStartsOn)})`);
  const results: { id: string; ok: boolean; note: string }[] = [];
  for (const n of cycle.nominations) {
    try {
      const note = await activateAppointment({ officeType: n.officeType, departmentId: n.departmentId, committeeId: n.committeeId, cellId: n.cellId, position: n.position, memberId: n.nomineeMemberId, startsOn: cycle.termStartsOn, endsOn: cycle.termEndsOn, by });
      await prisma.nomination.update({ where: { id: n.id }, data: { status: 'ACTIVATED', activationNote: note } });
      results.push({ id: n.id, ok: true, note });
    } catch (e) {
      const note = String((e as Error).message).slice(0, 300);
      await prisma.nomination.update({ where: { id: n.id }, data: { activationNote: note } });
      results.push({ id: n.id, ok: false, note });
    }
  }
  const left = await prisma.nomination.count({ where: { cycleId: id, status: 'RATIFIED' } });
  if (!left && results.length) await prisma.nominationCycle.update({ where: { id }, data: { status: 'ACTIVATED', activatedAt: new Date() } });
  await audit(by, 'NOMINATION_CYCLE_ACTIVATE', 'NominationCycle', id, { done: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length });
  res.json({ results });
});

nominationRoutes.post('/cycles/:id/close', clerk, async (req, res) => {
  const id = String(req.params.id), reason = text(req.body?.reason, 'A reason', 300);
  const { count } = await prisma.nominationCycle.updateMany({ where: { id, status: 'OPEN' }, data: { status: 'CLOSED', closeReason: reason } });
  if (!count) throw new HttpError(409, 'Only an open cycle can be closed');
  await audit(res.locals.user.id, 'NOMINATION_CYCLE_CLOSE', 'NominationCycle', id, { reason });
  res.json({ ok: true });
});

nominationRoutes.get('/history', async (_req, res) => {
  const rows = await prisma.nomination.findMany({ where: { status: { in: ['RATIFIED', 'ACTIVATED'] } }, include: { cycle: true }, orderBy: { createdAt: 'desc' }, take: 300 });
  const names = new Map((await prisma.member.findMany({ where: { id: { in: rows.map((x) => x.nomineeMemberId) } }, select: { id: true, fullName: true } })).map((m) => [m.id, m.fullName]));
  const t = await targetNames(rows);
  res.json(rows.map((x) => ({ id: x.id, year: x.cycle.year, name: names.get(x.nomineeMemberId) ?? 'Unknown', office: OFFICES[x.officeType]?.label ?? x.officeType, target: t.d.get(x.departmentId ?? '') ?? t.c.get(x.committeeId ?? '') ?? t.p.get(x.cellId ?? '') ?? '' })));
});
nominationRoutes.get('/cycles/:id/pdf', async (req, res) => {
  need(res.locals.user, ...VIEWERS);
  const c = await prisma.nominationCycle.findUniqueOrThrow({ where: { id: String(req.params.id) }, include: { nominations: true } });
  const names = new Map((await prisma.member.findMany({ where: { id: { in: c.nominations.map((x) => x.nomineeMemberId) } }, select: { id: true, fullName: true } })).map((m) => [m.id, m.fullName]));
  const t = await targetNames(c.nominations);
  const doc = new PDFDocument({ size: 'A4', margin: 40 });
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="nominations.pdf"' });
  doc.pipe(res);
  doc.fontSize(14).text(c.title).fontSize(9).text(`Confidential. Term ${iso(c.termStartsOn)} to ${iso(c.termEndsOn)}.`).moveDown();
  const rows = c.nominations.map((x) => [names.get(x.nomineeMemberId) ?? 'Unknown', OFFICES[x.officeType]?.label ?? x.officeType, t.d.get(x.departmentId ?? '') ?? t.c.get(x.committeeId ?? '') ?? t.p.get(x.cellId ?? '') ?? '', x.status.toLowerCase()]);
  if (rows.length) drawTable(doc, [{ title: 'Nominee', width: 160 }, { title: 'Office', width: 130 }, { title: 'Area', width: 140 }, { title: 'Status', width: 80 }], rows);
  await audit(res.locals.user.id, 'NOMINATION_EXPORT', 'NominationCycle', c.id);
  doc.end();
});
