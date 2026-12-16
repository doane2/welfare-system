import type { Prisma } from '../generated/prisma';
import { prisma } from './prisma';

export const audit = (
  userId: string, action: string, entity: string, entityId?: string,
  details?: Prisma.InputJsonValue, db: Prisma.TransactionClient = prisma,
) => db.auditLog.create({ data: { userId, action, entity, entityId, details } });
