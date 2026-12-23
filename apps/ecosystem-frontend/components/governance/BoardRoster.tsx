'use client';
import { Empty } from '../ui';

const chip = { color: '#1d5f8a', borderColor: '#1d5f8a55', marginRight: 4 } as const;

export default function BoardRoster({ entries }: { entries: any[] }) {
  if (!entries?.length) return <Empty>No Board members yet. Add the Pastor, Elders and Deacons, and appoint department leaders.</Empty>;
  return (
    <div className="scroll"><table>
      <thead><tr><th>#</th><th>Member</th><th>Role on the Board</th><th>Department tags</th></tr></thead>
      <tbody>{entries.map((e, i) => (
        <tr key={e.key}>
          <td>{i + 1}</td><td><b>{e.name}</b></td><td>{e.titles.join(', ')}</td>
          <td>{e.tags.length ? e.tags.map((t: any, j: number) => (
            <span key={j} className="gx-pill" style={t.kind === 'ELDER_IN_CHARGE' ? { ...chip, color: '#7c5cd6', borderColor: '#7c5cd655' } : chip}>
              {t.kind === 'ELDER_IN_CHARGE' ? 'Elder in charge: ' : 'Leader: '}{t.label}
            </span>
          )) : '-'}</td>
        </tr>
      ))}</tbody>
    </table></div>
  );
}