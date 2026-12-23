'use client';
import { useState } from 'react';
import { useLoad } from './useLoad';
import { call } from '../lib/api';
import { Card } from './ui';

export default function JoinDepartment() {
  const { data, error, run } = useLoad('/department-joins/mine');
  const [id, setId] = useState('');
  if (!data?.linked) return null;
  const mine = data.departments.filter((d: any) => d.state);
  return (
    <Card title="Serve in a department">
      {error && <p className="error">{error}</p>}
      <div className="gx-row">
        <select aria-label="Department" value={id} onChange={(e) => setId(e.target.value)}>
          <option value="">Choose a department</option>
          {data.departments.filter((d: any) => !d.state).map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <button type="button" className="gx-btn" disabled={!id} onClick={() => run(async () => { await call('/department-joins', { departmentId: id }); setId(''); })}>Ask to join</button>
      </div>
      {mine.length > 0 && <ul className="rd-list" style={{ marginTop: 10 }}>{mine.map((d: any) => <li key={d.id}><span>{d.name}</span><small>{d.state === 'JOINED' ? 'Member' : 'Waiting for the leader'}</small></li>)}</ul>}
    </Card>
  );
}