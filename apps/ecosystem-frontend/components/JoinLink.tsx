'use client';
import { useEffect, useState } from 'react';
import { call } from '../lib/api';

export default function JoinLink() {
  const [token, setToken] = useState<string | null>(null);
  const [note, setNote] = useState('');
  useEffect(() => { call('/join-link').then((r) => setToken(r.token)).catch(() => setToken(null)); }, []);
  if (token === null) return null;
  const url = token ? `${window.location.origin}/join?t=${token}` : '';
  const set = (action: 'new' | 'off') => call('/join-link', { action }).then((r) => { setToken(r.token); setNote(''); }).catch((e) => setNote(e.message));
  return (
    <div className="dx-card">
      <h4>Member self-registration link</h4>
      <p className="mute">{token ? 'Anyone with this link can submit the form. Submissions wait as Pending until you approve them (open the member and change the status to Active).' : 'Self-registration is switched off.'}</p>
      {url && <input readOnly aria-label="Registration link" value={url} onFocus={(e) => e.currentTarget.select()} />}
      <div className="dx-row" style={{ marginTop: 8 }}>
        {url && <button type="button" className="dx-btn sm" onClick={() => navigator.clipboard.writeText(url).then(() => setNote('Copied'))}>Copy link</button>}
        {url && <a className="dx-btn sm ghost" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`Register as a member of Crater SDA Church: ${url}`)}`}>Share on WhatsApp</a>}
        <button type="button" className="dx-btn sm ghost" onClick={() => (!token || window.confirm('The old link will stop working. Continue?')) && set('new')}>{token ? 'Replace link' : 'Create link'}</button>
        {token && <button type="button" className="dx-btn sm ghost" onClick={() => window.confirm('Switch off self-registration?') && set('off')}>Switch off</button>}
        <span className="mute">{note}</span>
      </div>
    </div>
  );
}