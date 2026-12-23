'use client';
import { useGovernance } from '../../components/useGovernance';
import Pipeline from '../../components/governance/Pipeline';
import NilReport from '../../components/governance/NilReport';
import { Card, Empty } from '../../components/ui';

export default function Governance() {
  const { data, error, run, send } = useGovernance();
  if (!data) return <p className="error">{error || 'Loading...'}</p>;
  const mine = data.departments.filter((d: any) => data.leads.includes(d.id));

  return (
    <>
      <div className="gx-hero">
        <h2>Departments and agendas</h2>
        <p>Follow each agenda item from your department, through the Church Clerk, to the Church Board.</p>
        <div className="gx-row"><a className="gx-btn light" href="/committees">Committees and resolutions</a></div>
      </div>
      <p className="error">{error}</p>

      <NilReport />
      {mine.length > 0 && (
        <Card title="New agenda item">
          <form className="gx-form" onSubmit={send('items')}>
            <label>Department
              <select name="departmentId">{mine.map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
            </label>
            <label>Title<input name="title" required /></label>
            <label className="wide">Background<textarea name="background" placeholder="Why does this matter, and what is being asked?" /></label>
            <div className="wide"><button className="gx-btn">Create draft</button></div>
          </form>
        </Card>
      )}

      <Card title="Agenda pipeline"><Pipeline data={data} run={run} clerk={false} /></Card>

      <Card title="Departments">
        {data.departments.length ? (
          <div className="gx-grid3">
            {data.departments.map((d: any) => (
              <div key={d.id} className="gx-ccard">
                <h3>{d.name}</h3>
                <p className="gx-muted">{d.members.length} member(s)</p>
                <p>{d.members.map((m: any) => m.member.fullName).join(', ') || 'No members listed yet'}</p>
              </div>
            ))}
          </div>
        ) : <Empty>No departments to show.</Empty>}
      </Card>
    </>
  );
}
