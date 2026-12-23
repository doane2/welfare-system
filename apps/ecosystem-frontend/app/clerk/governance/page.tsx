'use client';
import { useState } from 'react';
import { useGovernance } from '../../../components/useGovernance';
import Pipeline from '../../../components/governance/Pipeline';
import Appointments from '../../../components/governance/Appointments';
import BoardOffices from '../../../components/governance/BoardOffices';
import BusinessMeetings from '../../../components/governance/BusinessMeetings';
import { call } from '../../../lib/api';
import { Card, Tabs } from '../../../components/ui';

const TABS: [string, string][] = [
  ['pipeline', 'Agenda pipeline'], ['board', 'Church Board'], ['business', 'Business meetings'], ['people', 'Meetings and appointments'],
];

export default function ClerkGovernance() {
  const gov = useGovernance();
  const [tab, setTab] = useState('pipeline');
  return (
    <>
      <div className="gx-hero">
        <h2>Governance</h2>
        <p>Agendas from departments, the Church Board, and church business meetings. Committees and resolutions live under Committees.</p>
        <div className="gx-row">
          <a className="gx-btn light" href="/committees">Committees and resolutions</a>
          <a className="gx-btn light" href="/board">Church Board screen</a>
          <a className="gx-btn light" href="/clerk/meetings">Meetings and minutes</a>
          <a className="gx-btn light" href="/departments">Departments</a>
        </div>
      </div>
      <p className="error">{gov.error}</p>
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      {tab === 'pipeline' && (gov.data ? (
        <>
          <Card title="Record an agenda item">
            <form className="gx-form" onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; const body = Object.fromEntries(new FormData(form)); gov.run(async () => { await call('/board/agenda', body); form.reset(); }); }}>
              <label>Title<input name="title" required maxLength={200} /></label>
              <label className="wide">Background<textarea name="background" /></label>
              <div className="wide"><button className="gx-btn">Add to the next Board agenda</button></div>
            </form>
          </Card>
          <Card title="Agenda pipeline"><Pipeline data={gov.data} run={gov.run} clerk /></Card>
        </>
      ) : <p className="gx-empty">Loading...</p>)}
      {tab === 'board' && <BoardOffices />}
      {tab === 'business' && <BusinessMeetings />}
      {tab === 'people' && (gov.data ? <Appointments data={gov.data} send={gov.send} run={gov.run} /> : <p className="gx-empty">Loading...</p>)}
    </>
  );
}