'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { call } from '../lib/api';
import MemberFields from './MemberFields';
import { Btn, Modal, useTask } from './cx/kit';

export default function LeaderRegister({ onDone }: { onDone: () => void }) {
  const [cells, setCells] = useState<any[]>([]);
  const [cell, setCell] = useState('');
  const [open, setOpen] = useState(false);
  const [dirty, setDirty] = useState(false);
  const t = useTask();
  useEffect(() => { call('/my-cells').then((c) => { setCells(c); setCell(c[0]?.id ?? ''); }).catch(() => setCells([])); }, []);
  if (!cells.length) return null;
  const close = () => { setOpen(false); setDirty(false); };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const body = { ...Object.fromEntries(fd), consent: fd.get('consent') === 'on', sendInvite: fd.get('sendInvite') === 'on' };
    t.run('register', async () => {
      const r = await call(`/my-cells/${cell}/members`, body);
      close(); onDone();
      t.push(`${r.fullName} registered as ${r.membershipNo}.${body.sendInvite && !r.invited ? ' The invitation was not sent; ask the Clerk.' : ''}`);
    });
  };
  return (
    <div className="dx">
      {t.toast}
      <div className="dx-row">
        {cells.length > 1 && <select aria-label="Prayer cell" value={cell} onChange={(e) => setCell(e.target.value)}>{cells.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}
        <Btn tip="Add a member to your cell and the church register" onClick={() => setOpen(true)}>Register member</Btn>
      </div>
      <Modal open={open} title={`Register member: ${cells.find((c) => c.id === cell)?.name ?? ''}`} dirty={dirty} onClose={close}
        footer={<><Btn variant="ghost" onClick={close}>Cancel</Btn><Btn type="submit" form="leader-member-form" busy={t.busy === 'register'} busyText="Registering...">Register member</Btn></>}>
        <form id="leader-member-form" onSubmit={submit} onChange={() => setDirty(true)}>
          <MemberFields m={{}} households={[]} cells={[]} isNew mode="leader" />
        </form>
      </Modal>
    </div>
  );
}