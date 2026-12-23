import { Router, type RequestHandler } from 'express';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { authenticate, requireRole } from '../../middleware/auth';
import { HttpError } from '../../middleware/errorHandler';

const OFFICERS = ['CHURCH_CLERK', 'CHURCH_ADMIN'];
const has = (u: any, ...roles: string[]) => u.roles.some((r: any) => roles.includes(r.role));
const leads = (u: any, id?: string | null) => u.roles.some((r: any) => r.role === 'DEPARTMENT_LEADER' && r.departmentId === id);
const text = (v: unknown) => String(v ?? '').trim();

export const quorumGuard: RequestHandler = async (req, _res, next) => {
  if (req.method !== 'POST') return next();
  const item = await prisma.agendaItem.findUnique({
    where: { id: String(req.params.id) },
    include: { meeting: { include: { committee: true, attendance: true } } },
  });
  const m = item?.meeting;
  if (m?.committee.quorum) {
    const present = m.attendance.filter((a) => a.status === 'PRESENT').length;
    if (present < m.committee.quorum) throw new HttpError(409, `No quorum: ${present} present, ${m.committee.quorum} needed`);
  }
  next();
};

export const extraRoutes = Router();
const signedIn = [authenticate, requireRole('CHURCH_CLERK', 'CHURCH_ADMIN', 'TREASURER', 'DEPARTMENT_LEADER', 'COMMITTEE_MEMBER', 'BOARD_MEMBER', 'SYSTEM_ADMIN', 'CELL_LEADER', 'CELL_SECRETARY', 'MEMBER')];

extraRoutes.get('/work-plans', signedIn, async (_req: any, res: any) => {
  const u = res.locals.user;
  const where = has(u, ...OFFICERS) ? {} : { id: { in: u.roles.map((r: any) => r.departmentId).filter(Boolean) } };
  const list = await prisma.department.findMany({ where, include: { workPlans: { orderBy: [{ year: 'desc' }, { createdAt: 'asc' }] } }, orderBy: { name: 'asc' } });
  res.json(list.map((d) => ({ ...d, canEdit: leads(u, d.id) })));
});
extraRoutes.post('/work-plans', signedIn, async (req: any, res: any) => {
  const b = req.body ?? {}, year = Number(b.year);
  if (!leads(res.locals.user, b.departmentId)) throw new HttpError(403, 'Not allowed');
  if (!text(b.objective) || !Number.isInteger(year) || year < 2020 || year > 2100) throw new HttpError(400, 'Year and objective are required');
  const item = await prisma.workPlanItem.create({ data: { departmentId: b.departmentId, year, objective: text(b.objective), activity: text(b.activity) || null, dueOn: b.dueOn ? new Date(b.dueOn) : null } });
  await audit(res.locals.user.id, 'WORKPLAN_CREATE', 'WorkPlanItem', item.id);
  res.json(item);
});
extraRoutes.post('/work-plans/:id/progress', signedIn, async (req: any, res: any) => {
  const item = await prisma.workPlanItem.findUniqueOrThrow({ where: { id: String(req.params.id) } });
  const progress = Number(req.body?.progress);
  if (!leads(res.locals.user, item.departmentId)) throw new HttpError(403, 'Not allowed');
  if (!Number.isInteger(progress) || progress < 0 || progress > 100) throw new HttpError(400, 'Progress is 0 to 100');
  await prisma.workPlanItem.update({ where: { id: item.id }, data: { progress } });
  await audit(res.locals.user.id, 'WORKPLAN_PROGRESS', 'WorkPlanItem', item.id, { progress });
  res.json({ ok: true });
});

async function access(u: any, itemId: string, write = false) {
  const item = await prisma.agendaItem.findUnique({ where: { id: itemId } });
  const open = item && ['DRAFT', 'AMENDMENT_REQUESTED'].includes(item.status);
  const circulated = item && ['SCHEDULED', 'DECIDED'].includes(item.status);
  const ok = item && (write
    ? has(u, 'CHURCH_CLERK') || (open && leads(u, item.departmentId))
    : has(u, 'CHURCH_CLERK') || leads(u, item.departmentId) || (circulated && u.roles.some((r: any) => r.role === 'BOARD_MEMBER' || (r.role === 'COMMITTEE_MEMBER' && r.committeeId === item.committeeId))));
  if (!ok) throw new HttpError(404, 'Not found');
}
const TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];

extraRoutes.get('/attachments/:itemId', signedIn, async (req: any, res: any) => {
  await access(res.locals.user, String(req.params.itemId));
  res.json(await prisma.document.findMany({ where: { entity: 'AgendaItem', entityId: String(req.params.itemId) }, select: { id: true, title: true }, orderBy: { createdAt: 'asc' } }));
});
extraRoutes.post('/attachments/:itemId', signedIn, async (req: any, res: any) => {
  const itemId = String(req.params.itemId), b = req.body ?? {};
  await access(res.locals.user, itemId, true);
  const data = new Uint8Array(Buffer.from(String(b.data ?? ''), 'base64'));
  if (!TYPES.includes(b.mimeType) || !data.length || data.length > 2_000_000) throw new HttpError(400, 'Use a PDF, Word, PNG or JPEG file under 2 MB');
  const d = await prisma.document.create({ data: { title: text(b.title).slice(0, 120) || 'attachment', entity: 'AgendaItem', entityId: itemId, fileKey: 'database', data, mimeType: b.mimeType, sizeBytes: data.length, uploadedById: res.locals.user.id } });
  await audit(res.locals.user.id, 'ATTACHMENT_UPLOAD', 'Document', d.id);
  res.json({ id: d.id });
});
extraRoutes.get('/attachment-file/:id', signedIn, async (req: any, res: any) => {
  const d = await prisma.document.findUnique({ where: { id: String(req.params.id) } });
  if (!d?.data || d.entity !== 'AgendaItem') throw new HttpError(404, 'Not found');
  await access(res.locals.user, d.entityId!);
  res.attachment(d.title).type(d.mimeType).send(Buffer.from(d.data));
});