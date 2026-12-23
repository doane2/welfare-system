import 'dotenv/config';

const jwtSecret = process.env.ECO_JWT_SECRET ?? '';
if (jwtSecret.length < 32) throw new Error('ECO_JWT_SECRET must be at least 32 characters');

const isProd = process.env.NODE_ENV === 'production';
const clean = (s: string) => s.trim().replace(/\/+$/, '');
const origins = (process.env.ECO_FRONTEND_URL ?? 'http://localhost:3100').split(',').map(clean).filter(Boolean);

if (isProd) {
  if (!origins.length || !origins.every((o) => o.startsWith('https://'))) throw new Error('ECO_FRONTEND_URL must be an https address');
  const live = ['live', 'production'].includes((process.env.ECO_MPESA_ENV ?? '').toLowerCase());
  if (live && process.env.ECO_ALLOW_TEST_PAYMENTS === 'yes') throw new Error('Remove ECO_ALLOW_TEST_PAYMENTS from production');
  if (live && (process.env.ECO_MPESA_CALLBACK_SECRET ?? '').length < 16) throw new Error('ECO_MPESA_CALLBACK_SECRET is too short');
} else {
  for (const o of ['http://localhost:3100', 'http://127.0.0.1:3100']) if (!origins.includes(o)) origins.push(o);
}

export const env = {
  jwtSecret,
  isProd,
  port: Number(process.env.ECO_PORT ?? 4100),
  origin: origins[0],
  origins,
  // Optional. Leave unset for a host-only cookie on the API host (works for portal.sdacrater.org -> api.sdacrater.org).
  cookieDomain: process.env.ECO_COOKIE_DOMAIN?.trim() || undefined,
};