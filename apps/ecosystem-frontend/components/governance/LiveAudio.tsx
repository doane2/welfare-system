'use client';
import { useEffect, useRef, useState } from 'react';
import { Room, RoomEvent, Track } from 'livekit-client';
import { call } from '../../lib/api';

export default function LiveAudio({ meetingId }: { meetingId: string }) {
  const [room, setRoom] = useState<Room | null>(null);
  const [mod, setMod] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [, setTick] = useState(0);
  const audio = useRef<HTMLDivElement>(null);
  const current = useRef<Room | null>(null);
  useEffect(() => () => { current.current?.disconnect(); }, []);
  const run = async (fn: () => Promise<any>) => { setError(''); try { await fn(); } catch (e) { setError((e as Error).message); } setTick((n) => n + 1); };

  const join = async () => {
    setBusy(true);
    await run(async () => {
      const r = await call(`/live/${meetingId}/join`, {});
      const next = new Room();
      const redraw = () => setTick((n) => n + 1);
      [RoomEvent.ParticipantConnected, RoomEvent.ParticipantDisconnected, RoomEvent.ActiveSpeakersChanged, RoomEvent.TrackMuted, RoomEvent.TrackUnmuted, RoomEvent.TrackPublished, RoomEvent.ParticipantAttributesChanged].forEach((e) => next.on(e, redraw));
      next.on(RoomEvent.TrackSubscribed, (t) => { if (t.kind === Track.Kind.Audio) audio.current?.appendChild(t.attach()); });
      next.on(RoomEvent.TrackUnsubscribed, (t) => { t.detach().forEach((el) => el.remove()); });
      next.on(RoomEvent.Disconnected, () => { current.current = null; setRoom(null); });
      await next.connect(r.url, r.token);
      await next.startAudio();
      current.current = next; setRoom(next); setMod(r.canModerate);
    });
    setBusy(false);
  };

  const me = room?.localParticipant;
  const people = room ? [room.localParticipant, ...Array.from(room.remoteParticipants.values())] : [];
  const hand = me?.attributes.hand === '1';
  return (
    <div className="gx-card">
      <div className="gx-card-head"><h3>Live audio</h3>{room && <span className="gx-muted">{people.length} connected</span>}</div>
      <div ref={audio} />
      {error && <p className="error">{error}</p>}
      {!room ? <button className="gx-btn" disabled={busy} onClick={join}>{busy ? 'Connecting...' : 'Join live audio'}</button> : (
        <>
          <div className="gx-row">
            <button className="gx-btn" onClick={() => run(() => me!.setMicrophoneEnabled(!me!.isMicrophoneEnabled))}>{me!.isMicrophoneEnabled ? 'Mute me' : 'Unmute me'}</button>
            <button className="gx-btn ghost" onClick={() => run(() => me!.setAttributes({ hand: hand ? '' : '1' }))}>{hand ? 'Lower hand' : 'Raise hand'}</button>
            <button className="gx-btn ghost" onClick={() => room.disconnect()}>Leave</button>
            {mod && <button className="gx-btn ghost danger" onClick={() => window.confirm('End audio for everyone?') && run(() => call(`/live/${meetingId}/end`, {}))}>End for all</button>}
          </div>
          <ul className="gx-trail">{people.map((p) => (
            <li key={p.identity}><b>{p.name}</b> {p.isSpeaking ? '(speaking)' : p.isMicrophoneEnabled ? '(mic on)' : '(muted)'}{p.attributes.hand === '1' ? ' - hand raised' : ''}
              {mod && p !== me && p.isMicrophoneEnabled && <button className="gx-btn ghost sm" onClick={() => run(() => call(`/live/${meetingId}/mute`, { identity: p.identity }))}>Mute</button>}
            </li>
          ))}</ul>
        </>
      )}
    </div>
  );
}
