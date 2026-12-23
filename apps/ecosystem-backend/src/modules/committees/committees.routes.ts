import { Router } from 'express';
import { authenticate, requireRole } from '../../middleware/auth';
import { str } from './committees.validator';
import * as svc from './committees.service';

export const committeeRoutes = Router();
committeeRoutes.use(authenticate);
const clerk = requireRole('CHURCH_CLERK');
const viewers = requireRole('CHURCH_CLERK', 'BOARD_MEMBER');
const me = (res: any) => res.locals.user;
const id = (req: any, k = 'id') => String(req.params[k]);

// Fixed paths first, so they are not mistaken for a committee id.
committeeRoutes.get('/', viewers, async (req, res) => res.json(await svc.list(me(res), req.query.archived === '1')));
committeeRoutes.get('/stats', viewers, async (_req, res) => res.json(await svc.stats(me(res))));
committeeRoutes.get('/people', clerk, async (req, res) => res.json(await svc.people(String(req.query.q ?? ''))));
committeeRoutes.get('/resolutions', viewers, async (_req, res) => res.json(await svc.resolutions(me(res))));
committeeRoutes.post('/resolutions/:id/assign', clerk, async (req, res) => res.json(await svc.assignResolution(me(res), id(req), req.body ?? {})));

committeeRoutes.post('/', clerk, async (req, res) => res.status(201).json(await svc.create(me(res), req.body ?? {})));
committeeRoutes.get('/:id', viewers, async (req, res) => res.json(await svc.detail(me(res), id(req))));
committeeRoutes.post('/:id/update', clerk, async (req, res) => res.json(await svc.update(me(res), id(req), req.body ?? {})));
committeeRoutes.post('/:id/archive', clerk, async (req, res) => res.json(await svc.archive(me(res), id(req), str(req.body?.reason, 'A reason', 500))));
committeeRoutes.post('/:id/restore', clerk, async (req, res) => res.json(await svc.restore(me(res), id(req))));

committeeRoutes.post('/:id/members', clerk, async (req, res) => res.status(201).json(await svc.appoint(me(res), id(req), req.body ?? {})));
committeeRoutes.post('/:id/members/:rowId/update', clerk, async (req, res) => res.json(await svc.updateSeat(me(res), id(req), id(req, 'rowId'), req.body ?? {})));
committeeRoutes.post('/:id/members/:rowId/retire', clerk, async (req, res) => res.json(await svc.retireSeat(me(res), id(req), id(req, 'rowId'), str(req.body?.reason, 'A reason', 500))));
