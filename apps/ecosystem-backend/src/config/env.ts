import 'dotenv/config';

const jwtSecret = process.env.ECO_JWT_SECRET ?? '';
if (jwtSecret.length < 32) throw new Error('ECO_JWT_SECRET must be at least 32 characters');

export const env = {
  jwtSecret,
  port: Number(process.env.ECO_PORT ?? 4100),
  origin: process.env.ECO_FRONTEND_URL ?? 'http://localhost:3100',
};
