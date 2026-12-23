import type { RequestHandler } from 'express';
import { env } from '../config/env';
import { AT_COOKIE, readCookie } from '../lib/cookies';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Cookie sessions need CSRF protection. A browser cannot add a custom header cross-site
 * without CORS approval, and CORS only approves our own portal origins. Requests without
 * the session cookie (the Safaricom callback, scripts) are not affected.
 */
export const csrfGuard: RequestHandler = (req, res, next) => {
  if (SAFE.has(req.method) || !readCookie(req, AT_COOKIE)) return next();
  const origin = req.headers.origin;
  const originOk = !origin || env.origins.includes(origin);
  if (!originOk || req.headers['x-requested-with'] !== 'crater') {
    return void res.status(403).json({ error: 'Request blocked. Reload the page and try again.' });
  }
  next();
};