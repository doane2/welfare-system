'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { call, download } from '../lib/api';
import { useLoad } from './useLoad';
import RecordFiles from './RecordFiles';
import { Card, Empty, fmtWhen } from './ui';

const key = (d: string | Date) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' });
const local = (d: string) => new Date(+new Date(d) + 3 * 36e5).toISOString().slice(0, 16);

function ChildForm({ event, household, onSave }: { event: any; household: any[]; onSave: (body: object) => void }) {
  const [names, setNames] = useState<string>(event.myChildren.map((c: any) => `${c.name}${c.age != null ? `, ${c.age}` : ''}`).join('\n'));
  const [consent, setConsent] = useState(false);
  const has = (n: string) => names.split('\n').some((l) => l.split(',')[0].trim() === n);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const children = names.split('\n').filter((l) => l.trim()).map((l) => { const [name, age] = l.split(','); return { name: name.trim(), age: age?.trim() }; });
    onSave({ children, consent });
  };
  return (
    <form className="gx-form" onSubmit={submit}>
      {household.length > 0 && <div className="gx-row">{household.map((c) => <button type="button" key={c.name} className="gx-btn ghost sm" disabled={has(c.name)} onClick={() => setNames((v) => [v.trim(), `${c.name}, ${c.age}`].filter(Boolean).join('\n'))}>+ {c.name}</button>)}</div>}
      <label>My children, one per line as Name, age<textarea rows={3} value={names} onChange={(e) => setNames(e.target.value)} /></label>
      <label className="gx-check"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> I am their parent or guardian and consent to recording these details</label>
      <div><button className="gx-btn sm">Save children</button></div>
    </form>
  );
}

const addDays = (k: string, n: number) => new Date(Date.parse(`${k}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const sundayOf = (k: string) => addDays(k, -new Date(`${k}T00:00:00Z`).getUTCDay());

function WeekView({ events, start, picked, onPick }: { events: any[]; start: string; picked: string; onPick: (k: string) => void }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 6 }}>
      {Array.from({ length: 7 }, (_, i) => addDays(start, i)).map((k) => {
        const today = events.filter((e) => key(e.startsAt) === k);
        return (
          <div key={k} style={{ border: picked === k ? '2px solid #c99a2e' : '1px solid #d9e2ec', borderRadius: 10, padding: 8, minHeight: 90 }}>
            <button type="button" className="gx-btn ghost sm" onClick={() => onPick(k)}>{new Date(`${k}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}</button>
            {today.map((e) => <p key={e.id} style={{ margin: '6px 0 0', fontSize: 13 }}><b>{new Date(e.startsAt).toLocaleTimeString('en-GB', { timeZone: 'Africa/Nairobi', hour: '2-digit', minute: '2-digit' })}</b> {e.title}</p>)}
          </div>
        );
      })}
    </div>
  );
}
export default function EventsCalendar() {
  const { data, error, run } = useLoad('/calendar');
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [picked, setPicked] = useState('');
  const [query, setQuery] = useState('');
  const [week, setWeek] = useState(false);
  const [weekStart, setWeekStart] = useState(() => sundayOf(key(new Date())));
  const [edit, setEdit] = useState<any>(null);
  const [saved, setSaved] = useState(0);
  const [qr, setQr] = useState<{ id: string; url: string; image: string } | null>(null);
  const [household, setHousehold] = useState<any[]>([]);
  useEffect(() => { call('/calendar/household').then(setHousehold).catch(() => {}); }, []);
  if (!data) return <p className="error">{error || 'Loading calendar...'}</p>;
  const y = month.getFullYear(), m = month.getMonth();
  const post = (path: string, body: object = {}) => run(() => call(`/calendar${path}`, body, 'POST'));
  const move = (d: number) => (week ? setWeekStart((w) => addDays(w, 7 * d)) : setMonth(new Date(y, m + d, 1)));
  const q = query.trim().toLowerCase();
  const list = data.events.filter((e: any) => (q ? `${e.title} ${e.venue ?? ''} ${e.category}`.toLowerCase().includes(q) : picked ? key(e.startsAt) === picked : +new Date(e.startsAt) > Date.now() - 864e5)).slice(0, 20);

  const submit = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const body = Object.fromEntries(new FormData(ev.currentTarget));
    const path = edit ? `/calendar/${edit.id}/edit` : '/calendar';
    run(async () => {
      let r = await call(path, body, 'POST');
      if (r.clashes) {
        if (!window.confirm(`This venue is already in use:\n${r.clashes.join('\n')}\n\nSave anyway?`)) return;
        r = await call(path, { ...body, force: true }, 'POST');
      }
      setEdit(null);
      setSaved((n) => n + 1);
    });
  };

  return (
    <>
      <p className="error">{error}</p>
      <Card title={week ? `Week of ${weekStart}` : month.toLocaleString('en-GB', { month: 'long', year: 'numeric' })} action={<span><button className="gx-btn ghost sm" onClick={() => move(-1)}>&lsaquo;</button> <button className="gx-btn ghost sm" onClick={() => { setPicked(''); setQuery(''); }}>Upcoming</button> <button className="gx-btn ghost sm" onClick={() => setWeek((v) => !v)}>{week ? 'Month view' : 'Week view'}</button> <button className="gx-btn ghost sm" onClick={() => move(1)}>&rsaquo;</button></span>}>
        {week ? <WeekView events={data.events} start={weekStart} picked={picked} onPick={(k) => { setQuery(''); setPicked(k); }} /> : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4 }}>
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <small key={d}>{d}</small>)}
          {Array.from({ length: new Date(y, m, 1).getDay() }, (_, i) => <span key={`x${i}`} />)}
          {Array.from({ length: new Date(y, m + 1, 0).getDate() }, (_, i) => {
            const k = `${y}-${String(m + 1).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`;
            const n = data.events.filter((e: any) => key(e.startsAt) === k).length;
            return <button type="button" key={k} className={`gx-btn sm ${picked === k || n ? '' : 'ghost'}`} style={{ outline: picked === k ? '2px solid #c99a2e' : undefined }} onClick={() => { setQuery(''); setPicked(k); }}>{i + 1}{n ? ` \u2022${n}` : ''}</button>;
          })}
        </div>
        )}
        <div className="gx-row" style={{ marginTop: 10 }}>
          <input type="search" placeholder="Search events" aria-label="Search events" value={query} onChange={(e) => setQuery(e.target.value)} />
          <button type="button" className="gx-btn ghost sm" onClick={() => run(() => download('/calendar/feed.ics', 'crater-events.ics'))}>Add all to my phone calendar</button>
        </div>
      </Card>
      {data.manage && (
        <Card title={edit ? 'Edit event' : 'Add event'}>
          <form key={`${edit?.id ?? 'new'}-${saved}`} className="gx-form" onSubmit={submit}>
            <label>Title<input name="title" required defaultValue={edit?.title} /></label>
            <label>Starts<input name="startsAt" type="datetime-local" required defaultValue={edit ? local(edit.startsAt) : ''} /></label>
            <label>Ends<input name="endsAt" type="datetime-local" defaultValue={edit?.endsAt ? local(edit.endsAt) : ''} /></label>
            <label>Register by<input name="registerBy" type="datetime-local" defaultValue={edit?.registrationClosesAt ? local(edit.registrationClosesAt) : ''} /></label>
            <label>Venue<input name="venue" defaultValue={edit?.venue ?? ''} /></label>
            <label>Category<input name="category" defaultValue={edit?.category ?? 'GENERAL'} /></label>
            <label>Capacity<input name="capacity" type="number" min="1" defaultValue={edit?.capacity ?? ''} /></label>
            <label>Details<input name="description" defaultValue={edit?.description ?? ''} /></label>
            {!edit && <label>Repeats<select name="repeat" defaultValue=""><option value="">Does not repeat</option><option value="WEEKLY">Weekly</option><option value="MONTHLY">Monthly</option></select></label>}
            {!edit && <label>Number of times<input name="times" type="number" min="1" max="52" defaultValue="4" /></label>}
            {!edit && <label className="gx-check"><input name="prepTasks" type="checkbox" defaultChecked /> Create preparation tasks</label>}
            <label className="gx-check"><input name="childrenAllowed" type="checkbox" defaultChecked={edit?.childrenAllowed} /> Children take part</label>
            <div><button className="gx-btn">Save event</button> {edit && <button type="button" className="gx-btn ghost" onClick={() => setEdit(null)}>Stop editing</button>}</div>
          </form>
        </Card>
      )}
      {list.map((e: any) => {
        const openNow = !e.cancelledAt && +new Date(e.startsAt) > Date.now();
        const regOpen = openNow && (!e.registrationClosesAt || +new Date(e.registrationClosesAt) > Date.now());
        return (
          <Card key={e.id} title={e.title} action={openNow && (regOpen || e.mine) && <button className="gx-btn sm" onClick={() => post(`/${e.id}/register`)}>{e.mine ? 'Cancel my place' : 'Register me'}</button>}>
            <p className="gx-muted">{fmtWhen(e.startsAt)}{e.venue ? `, ${e.venue}` : ''}. {e.category}{e.seriesId ? ', repeating' : ''}. {e.adults} adults, {e.children} children, {e.adults + e.children} total{e.capacity ? ` of ${e.capacity}` : ''}.</p>
            {e.description && <p>{e.description}</p>}
            {openNow && e.registrationClosesAt && <p className="gx-muted">{regOpen ? `Register by ${fmtWhen(e.registrationClosesAt)}` : 'Registration has closed.'}</p>}
            {openNow && e.childrenAllowed && (regOpen || e.myChildren.length > 0) && <ChildForm key={JSON.stringify(e.myChildren)} event={e} household={household} onSave={(body) => post(`/${e.id}/register`, body)} />}
            <div className="gx-row">
              <button className="gx-btn ghost sm" onClick={() => run(() => download(`/calendar/${e.id}/event.ics`, 'event.ics'))}>Add to phone</button>
              <RecordFiles entity="Event" id={e.id} manage={data.manage} />
            </div>
            {data.manage && (
              <>
                {e.attendees.map((p: any) => <label key={p.id} className="gx-row"><input type="checkbox" checked={p.attended} onChange={() => run(() => call(`/records/registrations/${p.id}/attended`, {}, 'POST'))} />{p.name}</label>)}
                {e.childList.map((c: any) => <label key={c.id} className="gx-row"><input type="checkbox" checked={c.attended} onChange={() => post(`/child/${c.id}/attended`)} />{c.name} (child)</label>)}
                <div className="gx-row">
                  <button className="gx-btn ghost sm" onClick={() => run(() => download(`/calendar/${e.id}/list.pdf`, 'event-list.pdf'))}>PDF list</button>
                  {!e.cancelledAt && <button className="gx-btn ghost sm" onClick={() => run(async () => setQr({ id: e.id, ...(await call(`/calendar/${e.id}/qr?site=${encodeURIComponent(window.location.origin)}`)) }))}>Check-in QR</button>}
                  {openNow && <button className="gx-btn ghost sm" onClick={() => setEdit(e)}>Edit</button>}
                  {openNow && <button className="gx-btn ghost danger sm" onClick={() => window.confirm('Cancel this event?') && post(`/${e.id}/cancel`)}>Cancel event</button>}
                  {openNow && e.seriesId && <button className="gx-btn ghost danger sm" onClick={() => window.confirm('Cancel this and all later dates?') && post(`/${e.id}/cancel`, { series: true })}>Cancel series</button>}
                </div>
                {qr?.id === e.id && qr && <div><img src={qr.image} alt="Check-in QR code" width={240} height={240} /><br /><small className="gx-muted">{qr.url}</small></div>}
              </>
            )}
          </Card>
        );
      })}
      {!list.length && <Empty>No events to show.</Empty>}
    </>
  );
}