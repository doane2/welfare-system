'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { call } from '../../lib/api';
import PoweredBy from '../../components/PoweredBy';
import { CHURCH_NAME, CHURCH_PLACE, LOGO } from '../../lib/brand';
import { PASSWORD_MAX, PASSWORD_MIN, PASSWORD_SYMBOLS, newPasswordProblem, stripPassword } from '../../lib/validate';

export default function ActivateAccount() {
  const [token, setToken] = useState('');
  const [phase, setPhase] = useState<'checking' | 'ready' | 'invalid' | 'done'>('checking');
  const [info, setInfo] = useState<{ name: string; email: string | null } | null>(null);
  const [note, setNote] = useState('');
  const [bad, setBad] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('token') ?? '';
    setToken(t);
    if (!t) { setPhase('invalid'); setNote('This link is not valid. Open the link from your invitation email or SMS.'); setBad(true); return; }
    call(`/invites/check?token=${encodeURIComponent(t)}`)
      .then((d) => { setInfo(d); setPhase('ready'); })
      .catch((e) => { setPhase('invalid'); setNote((e as Error).message); setBad(true); });
  }, []);

  function clean(e: FormEvent<HTMLInputElement>) {
    const el = e.currentTarget;
    const c = stripPassword(el.value);
    if (c !== el.value) el.value = c;
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f: any = Object.fromEntries(new FormData(e.currentTarget));
    const problem = newPasswordProblem(String(f.newPassword ?? ''));
    if (problem) { setNote(problem); setBad(true); return; }
    if (f.newPassword !== f.confirm) { setNote('The two passwords do not match.'); setBad(true); return; }
    setBusy(true); setNote('');
    try { await call('/invites/activate', { token, newPassword: f.newPassword }); setPhase('done'); setBad(false); }
    catch (err) { setNote((err as Error).message); setBad(true); } finally { setBusy(false); }
  }

  return (
    <div className="auth" style={{ gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <div className="auth-pane">
        <div style={{ display: 'grid', gap: 22, justifyItems: 'center', width: '100%' }}>
          <div className="auth-brand">
            <span className="auth-logo"><img src={LOGO} alt="Crater SDA Church logo" /></span>
            <span className="auth-rule" aria-hidden="true" />
            <span className="auth-brand-text"><b>{CHURCH_NAME}</b><small>{CHURCH_PLACE}</small></span>
          </div>
          <div className="auth-card">
            {phase === 'checking' && <><h2>Checking your link…</h2><p className="sub">One moment.</p></>}
            {phase === 'invalid' && <><h2>Link not valid</h2><p className={`auth-note${bad ? ' bad' : ''}`} role="status">{note}</p><p className="sub" style={{ marginTop: 14 }}>The Church Clerk can send you a new invitation.</p></>}
            {phase === 'done' && (
              <><h2>Account activated</h2>
                <p className="sub">Your password is set. Sign in with {info?.email ?? 'your email address'}.</p>
                <a className="auth-btn" href="/login" style={{ display: 'block', textAlign: 'center', color: '#fff', textDecoration: 'none' }}>Go to sign in</a></>
            )}
            {phase === 'ready' && (
              <>
                <h2>Welcome, {info?.name}</h2>
                <p className="sub">Choose a password to activate your Crater SDA Church portal account. You will sign in with {info?.email ?? 'your email address'}.</p>
                <form onSubmit={submit}>
                  <label htmlFor="newPassword">New password</label>
                  <input id="newPassword" name="newPassword" type="password" autoComplete="new-password" minLength={PASSWORD_MIN} maxLength={PASSWORD_MAX} onInput={clean} required autoFocus />
                  <p className="auth-hint">{PASSWORD_MIN} to {PASSWORD_MAX} characters. Letters, numbers and {PASSWORD_SYMBOLS} only.</p>
                  <label htmlFor="confirm">Confirm password</label>
                  <input id="confirm" name="confirm" type="password" autoComplete="new-password" maxLength={PASSWORD_MAX} onInput={clean} required />
                  <button className="auth-btn" disabled={busy}>{busy ? 'Activating…' : 'Activate my account'}</button>
                </form>
                <p className={`auth-note${bad ? ' bad' : ''}`} role="status">{note}</p>
              </>
            )}
            <div className="auth-foot"><span><PoweredBy /></span></div>
          </div>
        </div>
      </div>
    </div>
  );
}