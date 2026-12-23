'use client';
import EventsCalendar from '../../components/EventsCalendar';
import { useLoad } from '../../components/useLoad';
import { call } from '../../lib/api';
import { Card, Empty, Kpi, fmtDay, fmtWhen } from '../../components/ui';

const COLUMNS: [string, string][] = [['TODO', 'To do'], ['DOING', 'In progress'], ['DONE', 'Done']];
const columnOf = (t: any) => (t.completedAt ? 'DONE' : t.status === 'DOING' ? 'DOING' : 'TODO');

export default function Hub() {
  const { data, error, run, send } = useLoad('/hub');
  if (!data) return <p className="error">{error || 'Loading...'}</p>;
  const now = Date.now(), tasks: any[] = data.tasks;
  const late = (t: any) => !t.completedAt && t.dueAt && +new Date(t.dueAt) < now;
  const post = (path: string, body: object = {}) => run(() => call(`/hub/tasks/${path}`, body, 'POST'));
  const meetings = data.agenda.filter((a: any) => a.kind === 'Meeting' && +new Date(a.at) >= now);
  const task = (t: any) => {
    const items: any[] = Array.isArray(t.checklist) ? t.checklist : [];
    const saveList = (next: any[]) => post(`${t.id}/checklist`, { items: next });
    return (
      <div key={t.id} draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', t.id)} style={{ border: '1px solid #d9e2ec', borderRadius: 10, padding: 10, marginBottom: 8, cursor: 'grab' }}>
        <b>{t.title}</b><br />
        <small className="gx-muted">{late(t) ? 'OVERDUE, ' : ''}{t.priority.toLowerCase()} priority, {t.assignee}{t.dueAt ? `, due ${fmtDay(t.dueAt)}` : ''}{items.length ? `, ${items.filter((x) => x.done).length}/${items.length} steps` : ''}</small>
        {items.map((x, i) => (
          <div key={i} className="gx-row">
            <input type="checkbox" aria-label={x.text} checked={x.done} onChange={() => saveList(items.map((y, n) => (n === i ? { ...y, done: !y.done } : y)))} />
            <span>{x.text}</span>
            <button type="button" className="gx-btn ghost sm" aria-label={`Remove ${x.text}`} onClick={() => saveList(items.filter((_, n) => n !== i))}>&times;</button>
          </div>
        ))}
        <form onSubmit={(e) => { e.preventDefault(); const f = e.currentTarget, v = String(new FormData(f).get('step') ?? '').trim(); if (v) { saveList([...items, { text: v, done: false }]); f.reset(); } }}>
          <input name="step" placeholder="Add a step, press Enter" aria-label="Add a step" />
        </form>
        <div className="gx-row">
          <select aria-label={`Move ${t.title}`} value={columnOf(t)} onChange={(e) => post(`${t.id}/move`, { status: e.target.value })}>{COLUMNS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
          {data.manage && <button className="gx-btn ghost danger sm" onClick={() => window.confirm('Delete this task?') && post(`${t.id}/delete`)}>Delete</button>}
        </div>
      </div>
    );
  };
  return (
    <>
      <div className="gx-hero"><h2>Calendar and tasks</h2><p>What is coming up and what needs doing.</p></div>
      <p className="error">{error}</p>
      <div className="gx-kpis">
        {COLUMNS.map(([k, n]) => <Kpi key={k} title={n} value={tasks.filter((t) => columnOf(t) === k).length} />)}
        <Kpi title="Overdue" value={tasks.filter(late).length} color="#d64545" />
      </div>
      <Card title="New task">
        <form className="gx-form" onSubmit={send('/hub/tasks')}>
          <label>Task<input name="title" required /></label>
          <label>Due<input name="due" type="date" /></label>
          <label>Priority<select name="priority" defaultValue="NORMAL"><option value="HIGH">High</option><option value="NORMAL">Normal</option><option value="LOW">Low</option></select></label>
          {data.manage && <label>Assign to<select name="assigneeId"><option value="">Me</option>{data.people.map((p: any) => <option key={p.id} value={p.id}>{p.fullName}</option>)}</select></label>}
          <div><button className="gx-btn">Add task</button></div>
        </form>
      </Card>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
        {COLUMNS.map(([k, n]) => (
          <div key={k} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain'); if (tasks.some((t) => t.id === id)) post(`${id}/move`, { status: k }); }}>
            <Card title={n}>
              {tasks.filter((t) => columnOf(t) === k).map(task)}
              {!tasks.some((t) => columnOf(t) === k) && <Empty>Drop tasks here.</Empty>}
            </Card>
          </div>
        ))}
      </div>
      {meetings.length > 0 && <Card title="Meetings ahead"><ul className="gx-trail">{meetings.map((a: any) => <li key={a.id}><b>{a.title}</b><small>{fmtWhen(a.at)}</small></li>)}</ul></Card>}
      <EventsCalendar />
    </>
  );
}