'use client';
import { useState } from 'react';
import EventsCalendar from '../../components/EventsCalendar';
import RecordFiles from '../../components/RecordFiles';
import { useLoad } from '../../components/useLoad';
import { call } from '../../lib/api';
import { Columns, Donut } from '../../components/Charts';
import { Card, Empty, Tabs, fmtDay, fmtWhen, label } from '../../components/ui';

export default function Records() {
  const { data, error, run, send } = useLoad('/records');
  const [tab, setTab] = useState('events');
  const [q, setQ] = useState('');
  if (!data) return <p className="error">{error || 'Loading...'}</p>;
  const { manage, events } = data;
  const found = (...v: any[]) => v.join(' ').toLowerCase().includes(q.trim().toLowerCase());
  const visitors = data.visitors.filter((v: any) => found(v.fullName, v.phone, v.cell.name));
  const assets = data.assets.filter((a: any) => found(a.name, a.location, a.condition));
  const post = (path: string, body: object = {}) => run(() => call(`/records/${path}`, body));
  const units = (c: string) => assets.filter((a: any) => a.condition === c).reduce((t: number, a: any) => t + a.quantity, 0);
  return (
    <>
      <div className="gx-hero"><h2>Events and records</h2><p>Sign up for events{manage ? ', follow up visitors and keep the asset register' : ''}.</p></div>
      <p className="error">{error}</p>
      {manage && tab !== 'events' && <input type="search" placeholder="Search records" aria-label="Search records" value={q} onChange={(e) => setQ(e.target.value)} />}
      {manage && <Tabs tabs={[['events', 'Events'], ['visitors', 'Visitors'], ['assets', 'Assets']]} value={tab} onChange={setTab} />}

      {tab === 'events' && <EventsCalendar />}

      {tab === 'visitors' && manage && (
        <>
          <Card title="Record a visitor">
            <form className="gx-form" onSubmit={send('/records/visitors')}>
              <label>Name<input name="fullName" required /></label>
              <label>Phone<input name="phone" /></label>
              <label>Prayer cell<select name="cellId" required>{data.cells.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
              <label>Visited on<input name="visitedOn" type="date" required /></label>
              <label className="gx-check"><input name="consent" type="checkbox" /> Agrees to be contacted</label>
              <div><button className="gx-btn">Save visitor</button></div>
            </form>
          </Card>
          <Card title="Follow-up">
            <ul className="gx-trail">{visitors.map((v: any) => (
              <li key={v.id}><b>{v.fullName}</b><small>{v.cell.name}, {fmtDay(v.visitedOn)}{v.consentToContact && v.phone ? `, ${v.phone}` : ''}</small>
                {v.followedUpAt ? <small>Followed up: {v.followUpNotes}</small> : v.consentToContact
                  ? <button className="gx-btn ghost sm" onClick={() => { const notes = window.prompt('Follow-up note'); if (notes) post(`visitors/${v.id}/follow-up`, { notes }); }}>Record follow-up</button>
                  : <small>No consent to contact</small>}</li>
            ))}</ul>
            {!visitors.length && <Empty>No visitors yet.</Empty>}
          </Card>
        </>
      )}

      {tab === 'assets' && manage && (
        <>
          <Card title="Condition"><Donut sub="items" data={[['GOOD', '#2f9e6f'], ['NEEDS_REPAIR', '#e08a1e'], ['BROKEN', '#d64545']].map(([c, color]) => ({ label: label(c), color, value: units(c) }))} /></Card>
          <Card title="Asset register">
            <form className="gx-form" onSubmit={send('/records/assets')}>
              <label>Item<input name="name" required /></label>
              <label>Location<input name="location" /></label>
              <label>Quantity<input name="quantity" type="number" min="1" defaultValue="1" required /></label>
              <div><button className="gx-btn">Add item</button></div>
            </form>
            {assets.map((a: any) => (
              <div key={a.id} className="gx-row" style={{ padding: '6px 0' }}>
                <b>{a.name}</b><span className="gx-muted">{a.quantity} {a.location ? `in ${a.location}` : ''}</span>
                <select aria-label={`Condition of ${a.name}`} value={a.condition} onChange={(e) => post(`assets/${a.id}`, { condition: e.target.value })}>{['GOOD', 'NEEDS_REPAIR', 'BROKEN'].map((c) => <option key={c} value={c}>{label(c)}</option>)}</select>
                <button className="gx-btn ghost danger sm" onClick={() => window.confirm(`Retire ${a.name}?`) && post(`assets/${a.id}`, { retire: true })}>Retire</button>
                <RecordFiles entity="Asset" id={a.id} manage />
              </div>
            ))}
            {!assets.length && <Empty>No assets recorded.</Empty>}
          </Card>
        </>
      )}
    </>
  );
}