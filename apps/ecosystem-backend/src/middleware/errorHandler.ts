import type { ErrorRequestHandler } from 'express';

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) return void res.status(err.status).json({ error: err.message });
  const message = String(err?.message ?? '');
  if (message.includes('ROLE_LIMIT')) return void res.status(409).json({ error: 'That office already has 3 active holders' });
  if (message.includes('PRIMARY_ADMIN')) return void res.status(403).json({ error: 'The primary administrator cannot be changed' });
  if (err?.code === 'P2002') return void res.status(409).json({ error: 'That name or code is already in use' });
  if (err?.code === 'P2025') return void res.status(404).json({ error: 'Not found' });
  if (err?.code === 'P2034') return void res.status(409).json({ error: 'Busy, please try again' });
  console.error(err);
  res.status(err?.status ?? 500).json({ error: 'Request failed' });
};
