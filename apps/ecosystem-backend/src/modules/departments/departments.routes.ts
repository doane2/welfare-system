import { Router } from 'express';
import { authenticate, requireRole } from '../../middleware/auth';
import * as c from './departments.controller';

export const departmentRoutes = Router();
const clerk = requireRole('CHURCH_CLERK');
departmentRoutes.use(authenticate, requireRole('CHURCH_CLERK', 'BOARD_MEMBER', 'DEPARTMENT_LEADER'));

departmentRoutes.get('/', c.list);
departmentRoutes.get('/member-lookup', c.lookup);
departmentRoutes.post('/', clerk, c.create);

// plan items addressed by their own id (before the /:id routes)
departmentRoutes.patch('/objectives/:oid', c.editObjective);
departmentRoutes.delete('/objectives/:oid', c.dropObjective);
departmentRoutes.post('/objectives/:oid/milestones', c.addMilestone);
departmentRoutes.post('/objectives/:oid/activities', c.addActivity);
departmentRoutes.patch('/milestones/:mid', c.editMilestone);
departmentRoutes.delete('/milestones/:mid', c.dropMilestone);
departmentRoutes.patch('/activities/:aid', c.editActivity);

departmentRoutes.get('/:id', c.get);
departmentRoutes.patch('/:id', c.update);
departmentRoutes.post('/:id/archive', clerk, c.archive);
departmentRoutes.post('/:id/restore', clerk, c.restore);
departmentRoutes.delete('/:id', clerk, c.remove);

departmentRoutes.get('/:id/roster', c.roster);
departmentRoutes.post('/:id/roster', c.addMember);
departmentRoutes.patch('/:id/roster/:rowId', c.changeRole);
departmentRoutes.post('/:id/roster/:rowId/retire', c.retire);
departmentRoutes.get('/:id/history', c.history);

departmentRoutes.get('/:id/plan', c.plan);
departmentRoutes.post('/:id/objectives', c.addObjective);
departmentRoutes.get('/:id/calendar', c.calendar);
departmentRoutes.get('/:id/budget', c.budget);
departmentRoutes.get('/:id/meetings', c.meetings);
departmentRoutes.get('/:id/documents', c.documents);
departmentRoutes.post('/:id/documents', c.upload);
departmentRoutes.get('/:id/documents/:docId/file', c.file);
departmentRoutes.get('/:id/report.pdf', c.report);