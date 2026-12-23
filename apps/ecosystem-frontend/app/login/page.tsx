'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { call } from '../../lib/api';
import { homeFor } from '../../lib/auth';
import { Icon } from '../../components/Icon';
import PoweredBy from '../../components/PoweredBy';
import { CHURCH_NAME, CHURCH_PLACE, LOGO } from '../../lib/brand';
import {
  EMAIL_MAX, PASSWORD_BLOCKED, PASSWORD_MAX, PASSWORD_MIN, PASSWORD_SYMBOLS,
  isEmail, newPasswordProblem, passwordHasBlocked, stripEmail, stripPassword,
} from '../../lib/validate';

type Step = 'login' | 'code' | 'change' | 'forgot' | 'reset';

function Brand({ className = '' }: { className?: string }) {
  return (
    <div className={`auth-brand ${className}`.trim()}>
      <span className="auth-logo"><img src={LOGO} alt="Crater SDA Church logo" /></span>
      <span className="auth-rule" aria-hidden="true" />
      <span className="auth-brand-text"><b>{CHURCH_NAME}</b><small>{CHURCH_PLACE}</small></span>
    </div>
  );
}

export default function Login() {
  const router = useRouter();
  const [step, setStep] = useState<Step>('login');
  const [note, setNote] = useState('');
  const [bad, setBad] = useState(false);
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const [challenge, setChallenge] = useState('');
  const [wait, setWait] = useState(0);
  const [sent, setSent] = useState<any>(null);
  const [pwHint, setPwHint] = useState('');
  const password = useRef('');

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get('expired')) say('Your session ended. Please sign in again.');
    if (q.get('step') === 'forgot') setStep('forgot');
  }, []);
  useEffect(() => { if (wait > 0) { const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t); } }, [wait]);
  useEffect(() => { setPwHint(''); }, [step]);

  const say = (m: string, isBad = false) => { setNote(m); setBad(isBad); };
  const where = (r: any) => {
    const parts = [r.sentTo?.email, r.sentTo?.phone].filter(Boolean).join(' / ');
    if (r.via?.length) return `We sent a 6-digit code by ${r.via.join(' and ')}${parts ? ` (${parts})` : ''}.`;
    if (r.cooldown) return 'A code was sent a moment ago. Check your email and phone.';
    if (r.devConsole) return 'Development mode: the code was printed in the API console.';
    return 'Enter the 6-digit code.';
  };
  async function enter(mustChange: boolean) {
    if (mustChange) { setStep('change'); say('Choose a new password to continue.'); return; }
    const me = await call('/auth/me');
    router.push(homeFor(me.roles));
  }

  // Live input filters: the email field keeps only characters an email can contain,
  // password fields drop blocked symbols as they are typed or pasted.
  function onEmail(e: React.FormEvent<HTMLInputElement>) {
    const el = e.currentTarget;
    const clean = stripEmail(el.value);
    if (clean !== el.value) el.value = clean;
    el.setCustomValidity(clean && !isEmail(clean) ? 'Enter a valid email address, like name@example.com' : '');
  }
  function onPassword(e: React.FormEvent<HTMLInputElement>, isNew = false) {
    const el = e.currentTarget;
    const clean = stripPassword(el.value);
    if (clean !== el.value) { el.value = clean; setPwHint(`Not allowed in passwords: ${PASSWORD_BLOCKED}`); } else setPwHint('');
    el.setCustomValidity(isNew ? newPasswordProblem(clean) : '');
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f: any = Object.fromEntries(new FormData(e.currentTarget));
    const email = String(f.email ?? '').trim().toLowerCase();
    if ((step === 'login' || recovering) && !isEmail(email)) { say('Enter a valid email address, like name@example.com.', true); return; }
    if (step === 'login' && passwordHasBlocked(String(f.password ?? ''))) { say(`Passwords cannot contain: ${PASSWORD_BLOCKED}`, true); return; }
    if (step === 'change' || step === 'reset') {
      const problem = newPasswordProblem(String(f.newPassword ?? ''));
      if (problem) { say(problem, true); return; }
    }
    setBusy(true); say('');
    try {
      if (step === 'forgot') { await call('/auth/forgot', { email }); say('If that account exists, a code has been sent.'); setStep('reset'); return; }
      if (step === 'reset') { await call('/auth/reset', { email, code: f.code, newPassword: f.newPassword }); say('Password changed. Sign in.'); setStep('login'); return; }
      if (step === 'change') { await call('/auth/change-password', { currentPassword: password.current, newPassword: f.newPassword }); password.current = ''; await enter(false); return; }
      if (step === 'code') { const d = await call('/auth/verify-code', { challenge, code: String(f.code).trim() }); await enter(d.mustChangePassword); return; }
      const d = await call('/auth/login', { email, password: f.password });
      password.current = f.password;
      if (d.codeRequired) { setChallenge(d.challenge); setSent(d); setStep('code'); setWait(60); say(where(d)); return; }
      await enter(d.mustChangePassword);
    } catch (err) { say((err as Error).message, true); } finally { setBusy(false); }
  }

  async function resend() {
    setBusy(true);
    try { const d = await call('/auth/resend-code', { challenge }); setSent(d); setWait(60); say(where(d)); }
    catch (err) { say((err as Error).message, true); } finally { setBusy(false); }
  }

  const recovering = step === 'forgot' || step === 'reset';
  const title = recovering ? 'Reset your password' : step === 'code' ? 'Enter your code' : step === 'change' ? 'Set a new password' : 'Welcome back';
  const sub = step === 'code' ? 'For your security, church officers confirm each sign-in with a code.' : step === 'change' ? `Use ${PASSWORD_MIN} to ${PASSWORD_MAX} characters.` : 'Sign in to the Crater SDA Church portal.';

  return (
    <div className="auth">
      <div className="auth-art">
        <div>
          <Brand />
          <h1>One secure place for the life of the church.</h1>
          <p>Membership, prayer cells, departments, governance, treasury and meetings, with every action recorded.</p>
        </div>
        <ul className="auth-points">
          <li><Icon name="shield" /> Two-step sign-in for church officers</li>
          <li><Icon name="cell" /> Prayer cell giving, receipts and reports</li>
          <li><Icon name="chart" /> Role dashboards with live figures</li>
        </ul>
      </div>

      <div className="auth-pane">
        <div className="auth-card">
          <Brand className="auth-brand-mobile" />
          <h2>{title}</h2>
          <p className="sub">{sub}</p>
          <form onSubmit={submit}>
            {(step === 'login' || recovering) && (
              <><label htmlFor="email">Email</label>
                <input id="email" name="email" type="email" inputMode="email" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={EMAIL_MAX} onInput={onEmail} required /></>
            )}
            {step === 'login' && (
              <><label htmlFor="password">Password</label>
                <div className="pw"><input id="password" name="password" type={show ? 'text' : 'password'} autoComplete="current-password" maxLength={PASSWORD_MAX} onInput={(e) => onPassword(e)} required />
                  <button type="button" className="eye" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}><Icon name="eye" size={18} /></button></div>
                {pwHint && <p className="auth-hint bad" role="status">{pwHint}</p>}</>
            )}
            {(step === 'code' || step === 'reset') && <><label htmlFor="code">6-digit code</label><input id="code" name="code" className="otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="\d{6}" required autoFocus /></>}
            {(step === 'change' || step === 'reset') && (
              <><label htmlFor="newPassword">New password</label>
                <input id="newPassword" name="newPassword" type="password" autoComplete="new-password" minLength={PASSWORD_MIN} maxLength={PASSWORD_MAX} onInput={(e) => onPassword(e, true)} required />
                <p className={`auth-hint${pwHint ? ' bad' : ''}`}>{pwHint || `${PASSWORD_MIN} to ${PASSWORD_MAX} characters. Letters, numbers and ${PASSWORD_SYMBOLS} only.`}</p></>
            )}
            <div className="auth-actions">
              <button className="auth-btn" disabled={busy}>{busy ? 'Please wait...' : step === 'forgot' ? 'Send code' : step === 'code' ? 'Verify and sign in' : 'Continue'}</button>
              {step === 'login' && (
                <a className="auth-forgot" href="/login?step=forgot" onClick={(e) => { e.preventDefault(); say(''); setStep('forgot'); }}>Forgot password?</a>
              )}
            </div>
          </form>
          <p className={`auth-note${bad ? ' bad' : ''}`} role="status">{note}</p>
          {step !== 'login' && (
            <div className="auth-links">
              {step === 'code' ? (
                <><button type="button" onClick={() => { setStep('login'); say(''); }}>Back</button>
                  <button type="button" disabled={wait > 0 || busy} onClick={resend}>{wait > 0 ? `Resend code in ${wait}s` : 'Resend code'}</button></>
              ) : (
                <button type="button" onClick={() => { say(''); setStep('login'); }}>Back to sign in</button>
              )}
            </div>
          )}
          <div className="auth-foot">
            <a href="/privacy">Privacy notice</a>
            <span><PoweredBy /></span>
          </div>
        </div>
      </div>
    </div>
  );
}
