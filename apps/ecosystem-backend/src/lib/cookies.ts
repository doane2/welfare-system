import type { Request, Response } from 'express';
import { env } from '../config/env';

export const AT_COOKIE = 'eco_at';
const EIGHT_HOURS = 8 * 3600 * 1000;

const opts = () => ({
  httpOnly: true,
  secure: env.isProd,
  sameSite: 'lax' as const,
  path: '/',
  ...(env.cookieDomain ? { domain: env.cookieDomain } : {}),
});

export function readCookie(req: Request, name: string): string | undefined {
  const raw = req.headers.cookie;
  if (!raw) return undefined;
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i < 0 || part.slice(0, i).trim() !== name) continue;
    try { return decodeURIComponent(part.slice(i + 1).trim()); } catch { return undefined; }
  }
  return undefined;
}

export const setSession = (res: Response, token: string) => void res.cookie(AT_COOKIE, token, { ...opts(), maxAge: EIGHT_HOURS });
export const clearSession = (res: Response) => void res.clearCookie(AT_COOKIE, opts());