import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { HttpError } from '../../middleware/errorHandler';
import { signedIn } from '../../lib/guards';

/** Live Church Board audio on LiveKit. Only the Board and the Clerk receive a room token. */
export const liveRoutes = Router();
liveRoutes.use(...signedIn);

const cfg = () => {
  const { LIVEKIT_URL: url, LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret } = process.env;
  if (!url || !key || !secret) throw new HttpError(503, 'Live audio is not set up yet');
  return { url, key, secret };
};
const room = (id: string) => `board-${id}`;
const token = (sub: string, name: string, video: object, expiresIn: '1m' | '4h') =>
  jwt.sign({ name, video }, cfg().secret, { algorithm: 'HS256', issuer: cfg().key, subject: sub, expiresIn });
const moderator = (u: any) => u.roles.some((r: any) => r.role === 'CHURCH_CLERK' || (r.role === 'BOARD_MEMBER' && r.position === 'CHAIRPERSON'));

async function rpc(method: string, meetingId: string, body: object = {}) {
  const res = await fetch(`${cfg().url.replace(/^ws/, 'http')}/twirp/livekit.RoomService/${method}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token('server', 'server', { roomAdmin: true, roomCreate: true, room: room(meetingId) }, '1m')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ room: room(meetingId), ...body }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new HttpError(502, 'The audio service did not accept the request');
  return res.json() as Promise<any>;
}
export const endRoom = (meetingId: string) => rpc('DeleteRoom', meetingId);

async function liveMeeting(u: any, id: string) {
  if (!u.roles.some((r: any) => ['CHURCH_CLERK', 'BOARD_MEMBER'].includes(r.role))) throw new HttpError(403, 'Only Church Board members can join');
  const m = await prisma.meeting.findFirst({ where: { id, status: 'IN_PROGRESS', committee: { type: 'CHURCH_BOARD' } } });
  if (!m) throw new HttpError(409, 'This meeting is not open');
  return m;
}

liveRoutes.post('/:id/join', async (req, res) => {
  const u = res.locals.user, m = await liveMeeting(u, String(req.params.id));
  const access = token(u.id, u.fullName, { room: room(m.id), roomJoin: true, canSubscribe: true, canPublish: true, canPublishSources: ['microphone'], canUpdateOwnMetadata: true }, '4h');
  await prisma.meetingAttendance.upsert({ where: { meetingId_userId: { meetingId: m.id, userId: u.id } }, create: { meetingId: m.id, userId: u.id, status: 'PRESENT' }, update: { status: 'PRESENT' } });
  await audit(u.id, 'MEETING_AUDIO_JOIN', 'Meeting', m.id);
  res.json({ url: cfg().url, token: access, canModerate: moderator(u) });
});

liveRoutes.post('/:id/mute', async (req, res) => {
  const u = res.locals.user, m = await liveMeeting(u, String(req.params.id));
  if (!moderator(u)) throw new HttpError(403, 'Only the chair or the Church Clerk can mute others');
  const identity = String(req.body?.identity ?? '');
  const p = await rpc('GetParticipant', m.id, { identity });
  for (const t of p.tracks ?? []) await rpc('MutePublishedTrack', m.id, { identity, track_sid: t.sid, muted: true });
  res.json({ ok: true });
});

liveRoutes.post('/:id/end', async (req, res) => {
  const u = res.locals.user, m = await liveMeeting(u, String(req.params.id));
  if (!moderator(u)) throw new HttpError(403, 'Only the chair or the Church Clerk can end the audio');
  await endRoom(m.id);
  await audit(u.id, 'MEETING_AUDIO_END', 'Meeting', m.id);
  res.json({ ok: true });
});
