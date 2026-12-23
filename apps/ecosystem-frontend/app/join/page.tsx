'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { call } from '../../lib/api';
import MemberFields from '../../components/MemberFields';
import { CHURCH_NAME, LOGO } from '../../lib/brand';

export default function Join() {
  const [token, setToken] = useState('');
  const [cells, setCells] = useState<any[] | null>(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('t') ?? '';
    setToken(t);
    call(`/join?t=${encodeURIComponent(t)}`).then((r) => setCells(r.cells)).catch((e) => setError(e.message));
  }, []);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setBusy(true); setError('');
    try { await call('/join', { ...Object.fromEntries(fd), consent: fd.get('consent') === 'on', t: token }); setDone(true); }
    catch (er) { setError((er as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <div className="dx" style={{ maxWidth: 760, margin: '0 auto', padding: 16 }}>
      <div style={{ textAlign: 'center' }}><img src={LOGO} alt="" width={72} height={72} /><h2>{CHURCH_NAME}</h2><p>Membership registration</p></div>
      {done ? <div className="dx-card" role="status"><b>Thank you.</b> Your details have been sent to the Church Clerk for approval.</div> : (
        <div className="dx-card">
          {error && <p className="error" role="alert">{error}</p>}
          {cells && (
            <form onSubmit={submit}>
              <MemberFields m={{}} households={[]} cells={cells} isNew mode="public" />
              <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: 'absolute', left: -9999 }} />
              <button className="dx-btn" disabled={busy}>{busy ? 'Sending...' : 'Submit registration'}</button>
            </form>
          )}
          {!cells && !error && <p>Loading...</p>}
        </div>
      )}
    </div>
  );
}