import type { Express } from 'express';
import { publicVerifyRoutes } from '../verification/verify.routes';
import { reconcileRoutes } from '../statement-import/reconcile.routes';
import { bulkMemberRoutes } from '../statement-import/bulk-members.routes';
import { privacyRoutes } from '../privacy/privacy.routes';
import { transferRoutes } from '../transfers/transfers.routes';
import { milestoneRoutes } from '../milestones/milestones.routes';
import { nominationRoutes } from '../nominations/nominations.routes';
import { rosterRoutes } from '../rosters/rosters.routes';
import { bookingRoutes } from '../bookings/bookings.routes';
import { pastoralRoutes } from '../pastoral/pastoral.routes';
import { broadcastRoutes } from '../broadcast/broadcast.routes';
import { startRecommendedJobs } from '../../jobs/recommended';
import { quickRoutes } from '../prayer-cells/quick-attendance.routes';
import { lookupRoutes } from './lookup.routes';

/** One place that mounts every 3.8 route. Called once from app.ts, before the existing /api routes. */
export function mountRecommended(app: Express) {
  app.use('/api/public', publicVerifyRoutes);
  app.use('/api/reconcile', reconcileRoutes);
  app.use('/api/bulk-members', bulkMemberRoutes);
  app.use('/api/privacy', privacyRoutes);
  app.use('/api/transfers', transferRoutes);
  app.use('/api/milestones', milestoneRoutes);
  app.use('/api/nominations', nominationRoutes);
  app.use('/api/rosters', rosterRoutes);
  app.use('/api/bookings', bookingRoutes);
  app.use('/api/pastoral', pastoralRoutes);
  app.use('/api/broadcast', broadcastRoutes);
  app.use('/api/quick-attendance', quickRoutes);
  app.use('/api/lookup', lookupRoutes);
  startRecommendedJobs();
}
