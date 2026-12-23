'use client';
import './dx/dx.css';
import Link from 'next/link';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useT } from '../lib/i18n';
import { homeFor, signOut, useMe } from '../lib/auth';
import { CHURCH_NAME, LOGO } from '../lib/brand';
import { Icon } from './Icon';
import PoweredBy from './PoweredBy';
import DedicationAlert from './DedicationAlert';
import NotificationBell from './NotificationBell';
import { NAV } from './navConfig';
import { canOpen, isPublic } from '../lib/access';

const WORKSPACES: [string, string[]][] = [
  ['My space', ['MEMBER']], ['My cell', ['CELL_LEADER', 'CELL_SECRETARY']], ['Department', ['DEPARTMENT_LEADER']],
  ['Pastor', ['PASTOR']], ['Elder', ['ELDER']], ['Board and committees', ['BOARD_MEMBER', 'COMMITTEE_MEMBER']],
  ['Treasurer', ['TREASURER']], ['Church Clerk', ['CHURCH_CLERK']], ['Church Admin', ['CHURCH_ADMIN']], ['System', ['SYSTEM_ADMIN']],
];
const BARE = ['/login', '/verify', '/activate-account', '/join'];
const nice = (s: string) => { const t = s.toLowerCase().replace(/_/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1); };

export default function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { t, lang, setLang } = useT();
  const { me, ready } = useMe();
  const [open, setOpen] = useState(false);
  const [mini, setMini] = useState(false);
  const [online, setOnline] = useState(true);
  const [closed, setClosed] = useState<string[]>([]);
  const [view, setView] = useState('');
  useEffect(() => { try { setView(localStorage.getItem('eco-view') ?? ''); } catch { /* storage blocked */ } }, []);

  useEffect(() => { try { setMini(localStorage.getItem('eco-mini') === '1'); } catch { /* storage blocked */ } }, []);
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem('eco-nav-closed') ?? '[]');
      if (Array.isArray(v)) setClosed(v.filter((x) => typeof x === 'string'));
    } catch { /* storage blocked or bad value */ }
  }, []);
  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => {
    setOnline(navigator.onLine);
    const up = () => setOnline(true), down = () => setOnline(false);
    window.addEventListener('online', up); window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);

  const roles = me?.roles ?? [];
  const spaces = WORKSPACES.filter(([, r]) => r.some((x) => roles.includes(x)));
  const shown = spaces.find(([n]) => n === view)?.[1].filter((x) => roles.includes(x)) ?? roles;
  const switchTo = (name: string) => {
    setView(name);
    try { localStorage.setItem('eco-view', name); } catch { /* ignore */ }
    const r = spaces.find(([n]) => n === name)?.[1].filter((x) => roles.includes(x));
    window.location.assign(homeFor(r ?? roles));
  };
  const groups = useMemo(
    () => NAV.map((g) => ({ ...g, items: g.items.filter((i) => canOpen(i.href, shown)) })).filter((g) => g.items.length),
    [shown.join('|')], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const all = groups.flatMap((g) => g.items);
  const active = all.filter((i) => path === i.href || path.startsWith(i.href + '/')).sort((a, b) => b.href.length - a.href.length)[0];
  const activeGroup = groups.find((g) => !!active && g.items.includes(active))?.title;

  // Open the group that holds the page you are on.
  useEffect(() => {
    if (activeGroup) setClosed((c) => (c.includes(activeGroup) ? c.filter((x) => x !== activeGroup) : c));
  }, [activeGroup, path]);

  const toggleGroup = (title: string) => {
    const next = closed.includes(title) ? closed.filter((x) => x !== title) : [...closed, title];
    setClosed(next);
    try { localStorage.setItem('eco-nav-closed', JSON.stringify(next)); } catch { /* ignore */ }
  };

  // Page guard: a protected page is not even mounted until the roles allow it.
  const page = isPublic(path) || (me && canOpen(path, roles)) ? children : (
    <div role="status" style={{ padding: 24 }}>
      {!ready ? <p>Checking access...</p> : me
        ? <><h2>This page is not part of your dashboard</h2><p><Link href={homeFor(roles)}>Go to my home page</Link></p></>
        : <p>Checking access... <Link href="/login">Sign in</Link></p>}
    </div>
  );

  const footer = (
    <footer className="shell-foot">
      {/* footer: credit only */}<PoweredBy />
    </footer>
  );
  const bare = BARE.some((b) => path === b || path.startsWith(b + '/')) || (ready && !me);
  if (bare) {
    // The sign-in page carries its own privacy link and credit inside the card.
    const onLogin = path === '/login' || path.startsWith('/login/');
    const onActivate = path === '/activate-account' || path.startsWith('/activate-account/');
    return <div className="bare"><main className="bare-main">{page}</main>{onLogin || onActivate ? null : footer}</div>;
  }

  const initials = (me?.fullName ?? '').split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase() || '\u00b7';
  const toggleMini = () => { const v = !mini; setMini(v); try { localStorage.setItem('eco-mini', v ? '1' : '0'); } catch { /* ignore */ } };

  return (
    <div className={`shell${mini ? ' mini' : ''}`}>
      <aside className={`side${open ? ' open' : ''}`} aria-label="Main navigation">
        <Link className="brand" href="/">
          <span className="brand-logo"><img src={LOGO} alt="Crater SDA Church logo" /></span>
          <span className="brand-rule" aria-hidden="true" />
          <span className="brand-text"><b>{CHURCH_NAME}</b><small>Church portal</small></span>
        </Link>
        {spaces.length > 1 && (
          <select aria-label="Workspace" value={spaces.some(([n]) => n === view) ? view : ''} onChange={(e) => switchTo(e.target.value)} style={{ margin: '0 12px 8px' }}>
            <option value="">All my pages</option>
            {spaces.map(([n]) => <option key={n} value={n}>{n}</option>)}
          </select>
        )}
        <nav className="side-nav">
          {groups.map((g) => {
            const shut = !mini && closed.includes(g.title);
            return (
              <div key={g.title}>
                <button type="button" className="side-h side-h-btn" aria-expanded={!shut} onClick={() => toggleGroup(g.title)}>
                  <span>{t(g.title)}</span><Icon name="chev" size={14} />
                </button>
                {!shut && g.items.map((i) => (
                  <Link key={i.href} href={i.href} className={i === active ? 'on' : ''} title={t(i.label)} aria-current={i === active ? 'page' : undefined}>
                    <Icon name={i.icon} /><span>{t(i.label)}</span>
                  </Link>
                ))}
              </div>
            );
          })}
        </nav>
        <div className="side-foot">
          <span className="avatar">{initials}</span>
          <span className="side-user-text"><b>{me?.fullName ?? ''}</b><small>{roles[0] ? nice(roles[0]) : ''}</small></span>
          <button type="button" className="icon-btn dark" onClick={signOut} aria-label="Sign out" title="Sign out"><Icon name="logout" /></button>
        </div>
      </aside>
      {open && <div className="scrim" onClick={() => setOpen(false)} />}

      <div className="content">
        <div className="topbar">
          <button type="button" className="icon-btn burger" onClick={() => setOpen(true)} aria-label="Open menu"><Icon name="menu" /></button>
          <button type="button" className="icon-btn fold" onClick={toggleMini} aria-label="Collapse menu"><Icon name="menu" /></button>
          <b className="crumb">{active ? t(active.label) : 'Crater SDA Church Portal'}</b>
          <span className="grow" />
          {roles.includes('CHURCH_CLERK') && <DedicationAlert />}
          <NotificationBell />
          {!online && <span className="dx-badge bad">{t('Offline')}</span>}
          <button type="button" className="chip-btn" onClick={() => setLang(lang === 'en' ? 'sw' : 'en')} aria-label="Change language">{lang === 'en' ? 'Kiswahili' : 'English'}</button>
        </div>
        <main className="shell-main">{page}</main>
        {footer}
      </div>
    </div>
  );
}
