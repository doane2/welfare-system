import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma';

const adapter = new PrismaPg(
  { connectionString: process.env.ECO_DATABASE_URL, connectionTimeoutMillis: 30_000 },
  { schema: 'ecosystem' },
);
export const prisma = new PrismaClient({ adapter });
