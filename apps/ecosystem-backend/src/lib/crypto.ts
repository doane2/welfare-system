import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'crypto';
import { env } from '../config/env';
import { HttpError } from '../middleware/errorHandler';

let key: Buffer | null = null;
const getKey = () => {
  if (key) return key;
  const raw = process.env.ECO_PASTORAL_KEY ?? '';
  if (raw.length < 32 && process.env.NODE_ENV === 'production') throw new HttpError(503, 'Pastoral care needs ECO_PASTORAL_KEY (32+ characters) before it can be used');
  key = scryptSync(raw.length >= 32 ? raw : env.jwtSecret, 'eco-pastoral-v1', 32);
  return key;
};
export function seal(plain: string) {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', getKey(), iv);
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return `v1:${iv.toString('base64')}:${c.getAuthTag().toString('base64')}:${enc.toString('base64')}`;
}
export function unseal(blob: string) {
  try {
    const [v, iv, tag, enc] = blob.split(':');
    if (v !== 'v1') throw new Error('format');
    const d = createDecipheriv('aes-256-gcm', getKey(), Buffer.from(iv, 'base64'));
    d.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(enc, 'base64')), d.final()]).toString('utf8');
  } catch { return '[could not be decrypted]'; }
}
