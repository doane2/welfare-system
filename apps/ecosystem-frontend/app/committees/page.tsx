'use client';
import { useState } from 'react';
import { useLoad } from '../../components/useLoad';
import Overview from '../../components/governance/Overview';
import CommitteesPanel from '../../components/governance/CommitteesPanel';
import ResolutionsPanel from '../../components/governance/ResolutionsPanel';
import { Tabs } from '../../components/ui';

const TABS: [string, string][] = [['overview', 'Overview'], ['committees', 'Committees'], ['resolutions', 'Resolutions']];

export default function Committees() {
  const stats = useLoad('/committees/stats');
  const list = useLoad('/committees');
  const res = useLoad('/committees/resolutions');
  const [tab, setTab] = useState('overview');
  const error = stats.error || list.error || res.error;
  return (
    <>
      <div className="gx-hero">
        <h2>Committees</h2>
        <p>Every committee in one place: the Church Board, departmental committees and others, with their members, terms, meetings and resolutions.</p>
      </div>
      <p className="error">{error}</p>
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      {tab === 'overview' && <Overview s={stats.data} />}
      {tab === 'committees' && <CommitteesPanel list={list.data} run={(t) => { list.run(t); stats.run(); }} />}
      {tab === 'resolutions' && <ResolutionsPanel res={res.data} run={res.run} />}
    </>
  );
}