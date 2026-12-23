import type { RequestHandler } from 'express';
import { HttpError } from '../../middleware/errorHandler';
import * as s from './departments.service';
import * as v from './departments.validator';

const u = (res: any) => res.locals.user;
const p = (req: any, k = 'id') => String(req.params[k]);
const year = (req: any) => v.whole(req.query.year ?? new Date().getFullYear(), 'Year', 2000, 2100);

export const list: RequestHandler = async (req, res) => { res.json(await s.list(u(res), req.query.archived === '1')); };
export const lookup: RequestHandler = async (req, res) => { res.json(await s.lookup(u(res), String(req.query.q ?? '').trim())); };
export const create: RequestHandler = async (req, res) => { res.status(201).json(await s.create(u(res), v.deptBody(req.body))); };
export const get: RequestHandler = async (req, res) => { res.json(await s.detail(u(res), p(req))); };
export const update: RequestHandler = async (req, res) => { res.json(await s.update(u(res), p(req), v.deptPatch(req.body))); };
export const archive: RequestHandler = async (req, res) => { res.json(await s.archive(u(res), p(req), v.text(req.body?.reason, 'Reason', 300))); };
export const restore: RequestHandler = async (req, res) => { res.json(await s.restore(u(res), p(req))); };
export const remove: RequestHandler = async (req, res) => { res.json(await s.remove(u(res), p(req))); };

export const roster: RequestHandler = async (req, res) => { res.json(await s.roster(u(res), p(req))); };
export const history: RequestHandler = async (req, res) => { res.json(await s.history(u(res), p(req))); };
export const addMember: RequestHandler = async (req, res) => { res.status(201).json(await s.addMember(u(res), p(req), v.memberBody(req.body))); };
export const changeRole: RequestHandler = async (req, res) => { res.json(await s.changeRole(u(res), p(req), p(req, 'rowId'), v.pick(req.body?.role, v.DEPT_ROLES, 'Role'))); };
export const retire: RequestHandler = async (req, res) => { res.json(await s.retire(u(res), p(req), p(req, 'rowId'), v.text(req.body?.reason, 'Reason', 300))); };

export const plan: RequestHandler = async (req, res) => { res.json(await s.plan(u(res), p(req), year(req))); };
export const addObjective: RequestHandler = async (req, res) => { res.status(201).json(await s.addObjective(u(res), p(req), v.objectiveBody(req.body))); };
export const editObjective: RequestHandler = async (req, res) => { res.json(await s.editObjective(u(res), p(req, 'oid'), v.objectivePatch(req.body))); };
export const dropObjective: RequestHandler = async (req, res) => { res.json(await s.dropObjective(u(res), p(req, 'oid'))); };
export const addMilestone: RequestHandler = async (req, res) => { res.status(201).json(await s.addMilestone(u(res), p(req, 'oid'), v.milestoneBody(req.body))); };
export const editMilestone: RequestHandler = async (req, res) => { res.json(await s.editMilestone(u(res), p(req, 'mid'), v.milestonePatch(req.body))); };
export const dropMilestone: RequestHandler = async (req, res) => { res.json(await s.dropMilestone(u(res), p(req, 'mid'))); };
export const addActivity: RequestHandler = async (req, res) => { res.status(201).json(await s.addActivity(u(res), p(req, 'oid'), v.activityBody(req.body))); };
export const editActivity: RequestHandler = async (req, res) => { res.json(await s.editActivity(u(res), p(req, 'aid'), v.activityPatch(req.body))); };

export const calendar: RequestHandler = async (req, res) => {
  const now = new Date();
  const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const from = req.query.from ? v.day(req.query.from, 'From') : first;
  const to = req.query.to ? v.day(req.query.to, 'To') : new Date(first.getTime() + 62 * 86400000);
  if (to < from || to.getTime() - from.getTime() > 400 * 86400000) throw new HttpError(400, 'Choose a range of up to 13 months');
  res.json(await s.calendar(u(res), p(req), from, to));
};
export const budget: RequestHandler = async (req, res) => { res.json(await s.budget(u(res), p(req))); };
export const meetings: RequestHandler = async (req, res) => { res.json(await s.meetings(u(res), p(req))); };
export const documents: RequestHandler = async (req, res) => { res.json(await s.documents(u(res), p(req))); };
export const upload: RequestHandler = async (req, res) => { res.status(201).json(await s.upload(u(res), p(req), req.body ?? {})); };
export const file: RequestHandler = async (req, res) => {
  const f = await s.fileOf(u(res), p(req), p(req, 'docId'));
  res.set({ 'Content-Type': f.mimeType, 'Content-Disposition': `attachment; filename="${f.title.replace(/[^\w.\- ]/g, '_')}"` });
  res.send(Buffer.from(f.data as Uint8Array));
};
export const report: RequestHandler = async (req, res) => { await s.reportPdf(u(res), p(req), year(req), res); };