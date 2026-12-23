import { Router } from 'express';
import type { RequestHandler } from 'express';
import { audit } from '../../lib/audit';
import { HttpError } from '../../middleware/errorHandler';
import { iso, signedIn, text } from '../../lib/guards';
import { seal, unseal } from '../../lib/crypto';
import { db } from '../board/board.lib';

/** Pastoral case notes. Private to the people holding a case, unless a holder shares the case with the pastoral council (read only). */
export const pastoralNotesRoutes = Router();
pastoralNotesRoutes.use(...signedIn);
const KINDS = ['GENERAL', 'VISIT', 'PRAYER', 'COUNSEL', 'FOLLOW_UP', 'REFERRAL'];
const accessOf = (userId: string) => db.pastoralAccess.findFirst({ where: { userId, revokedAt: null } });
const gate: RequestHandler = async (_req, res, next) => {
  const clerkRole = res.locals.user.roles.some((r: any) => r.role === 'CHURCH_CLERK');
  if (!clerkRole && !(await accessOf(res.locals.user.id))) throw new HttpError(403, 'You do not have pastoral care access');
  next();
};
pastoralNotesRoutes.use(gate);

const holds = (c: any, uid: string) => c.createdById === uid || c.assignedToId === uid;
const nameMap = async (ids: string[]) =>
  new Map<string, string>(((await db.user.findMany({ where: { id: { in: [...new Set(ids)] } }, select: { id: true, fullName: true } })) as any[]).map((u) => [u.id, u.fullName]));
async function caseFor(id: string, uid: string, write = false) {
  const c = await db.pastoralCase.findUnique({ where: { id } });
  if (!c || !(holds(c, uid) || (!write && c.sharedWithCouncil && (await accessOf(uid))))) throw new HttpError(404, 'Case not found');
  return c;
}

pastoralNotesRoutes.get('/team', async (_req, res) => {
  const rows: any[] = await db.pastoralAccess.findMany({ where: { revokedAt: null } });
  const n = await nameMap(rows.map((r) => r.userId));
  res.json(rows.map((r) => ({ id: r.userId, name: n.get(r.userId) ?? 'Unknown' })));
});

pastoralNotesRoutes.get('/council', async (_req, res) => {
  if (!(await accessOf(res.locals.user.id))) return void res.json([]);
  const uid = res.locals.user.id;
  const rows: any[] = await db.pastoralCase.findMany({ where: { sharedWithCouncil: true }, orderBy: { updatedAt: 'desc' }, take: 100 });
  const members = new Map<string, string>(((await db.member.findMany({ where: { id: { in: rows.map((r) => r.memberId) } }, select: { id: true, fullName: true } })) as any[]).map((m) => [m.id, m.fullName]));
  const holders = await nameMap(rows.map((r) => r.assignedToId));
  await audit(uid, 'PASTORAL_COUNCIL_LIST', 'PastoralCase');
  res.json(rows.map((r) => ({ id: r.id, member: members.get(r.memberId) ?? 'Unknown', type: r.type, status: r.status, holder: holders.get(r.assignedToId) ?? 'Unknown', sharedAt: iso(r.sharedAt) })));
});

pastoralNotesRoutes.get('/:caseId/notes', async (req, res) => {
  const uid = res.locals.user.id, id = String(req.params.caseId);
  const c = await caseFor(id, uid);
  const rows: any[] = await db.pastoralNote.findMany({ where: { caseId: id }, orderBy: { createdAt: 'desc' }, take: 200 });
  const n = await nameMap(rows.map((r) => r.authorId));
  await audit(uid, 'PASTORAL_NOTES_READ', 'PastoralCase', id);
  res.json({
    status: c.status, shared: c.sharedWithCouncil, sharedAt: iso(c.sharedAt),
    canWrite: holds(c, uid) && c.status !== 'CLOSED', canShare: holds(c, uid),
    notes: rows.map((r) => ({ id: r.id, kind: r.kind, body: unseal(r.bodySealed), by: n.get(r.authorId) ?? 'Unknown', at: r.createdAt, mine: r.authorId === uid })),
  });
});

pastoralNotesRoutes.post('/:caseId/notes', async (req, res) => {
  const uid = res.locals.user.id, id = String(req.params.caseId);
  const c = await caseFor(id, uid, true);
  if (c.status === 'CLOSED') throw new HttpError(409, 'This case is closed');
  const kind = KINDS.find((k) => k === req.body?.kind);
  if (!kind) throw new HttpError(400, 'Choose the kind of note');
  const row = await db.pastoralNote.create({ data: { caseId: id, kind, bodySealed: seal(text(req.body?.body, 'The note', 4000)), authorId: uid } });
  await db.pastoralCase.update({ where: { id }, data: { updatedAt: new Date() } });
  await audit(uid, 'PASTORAL_NOTE_ADD', 'PastoralCase', id, { kind });
  res.status(201).json({ id: row.id });
});

pastoralNotesRoutes.post('/:caseId/share', async (req, res) => {
  const uid = res.locals.user.id, id = String(req.params.caseId);
  await caseFor(id, uid, true);
  const shared = req.body?.shared === true || req.body?.shared === 'true';
  await db.pastoralCase.update({ where: { id }, data: shared ? { sharedWithCouncil: true, sharedAt: new Date(), sharedById: uid } : { sharedWithCouncil: false, sharedAt: null, sharedById: null } });
  await audit(uid, shared ? 'PASTORAL_CASE_SHARE' : 'PASTORAL_CASE_UNSHARE', 'PastoralCase', id);
  res.json({ ok: true });
});

pastoralNotesRoutes.post('/:caseId/reassign', async (req, res) => {
  const uid = res.locals.user.id, id = String(req.params.caseId);
  await caseFor(id, uid, true);
  const to = String(req.body?.assignedToId ?? '');
  if (!(await accessOf(to))) throw new HttpError(400, 'The new holder is not on the pastoral care access list');
  const subject = await db.pastoralCase.findUnique({ where: { id } });
  if ((await db.user.findUnique({ where: { id: to } }))?.memberId === subject?.memberId) throw new HttpError(400, 'A member cannot be their own carer');
  await db.pastoralCase.update({ where: { id }, data: { assignedToId: to } });
  await db.notification.create({ data: { userId: to, title: 'Pastoral care', body: 'Crater SDA: a pastoral care case has been assigned to you. Open Pastoral care in the portal.', status: 'SENT', sentAt: new Date() } });
  await audit(uid, 'PASTORAL_CASE_REASSIGN', 'PastoralCase', id, { to });
  res.json({ ok: true });
});