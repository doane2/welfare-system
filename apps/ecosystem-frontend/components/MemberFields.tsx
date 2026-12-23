'use client';
import './cx/cx.css';
import { Field, day } from './dx/ui';

export default function MemberFields({ m, households, cells, isNew, mode = 'clerk' }: { m: any; households: any[]; cells: any[]; isNew: boolean; mode?: 'clerk' | 'leader' | 'public' }) {
  const today = new Date().toISOString().slice(0, 10);
  const inp = (name: string, label: string, type = 'text', hint?: string, req = false) => (
    <Field label={label + (req ? ' *' : '')}>
      <input name={name} type={type} required={req} max={type === 'date' ? today : undefined} defaultValue={type === 'date' ? day(m[name]) : m[name] ?? ''} />
      {hint && <span className="cx-hint">{hint}</span>}
    </Field>
  );
  return (
    <div className="cx-form">
      {inp('fullName', 'Full name', 'text', 'Every member needs a different full name (all three names).', true)}
      {inp('phone', 'Phone', 'tel', 'Required for adults, e.g. 0712345678. One member per number.')}
      {inp('email', 'Email', 'email', 'Needed for portal access. One member per email.')}
      <Field label="Gender"><select name="gender" defaultValue={m.gender ?? ''}><option value="">Not recorded</option><option>Male</option><option>Female</option></select></Field>
      {inp('dateOfBirth', 'Date of birth', 'date')}
      {inp('joinedOn', 'Joined on', 'date')}
      {inp('baptismDate', 'Baptism date', 'date')}
      {inp('nextOfKinName', 'Next of kin')}
      {inp('nextOfKinPhone', 'Next of kin phone', 'tel')}
      {mode === 'clerk' && <Field label="Household">
        <select name="householdId" defaultValue={m.householdId ?? ''}><option value="">None</option>{households.map((h: any) => <option key={h.id} value={h.id}>{h.name}</option>)}</select>
      </Field>}
      <Field label="Or create a new household"><input name="householdName" placeholder="e.g. Kamau family" /></Field>
      <p className="cx-hint full" style={{ marginTop: -6 }}>A household is the family unit a member belongs to. Put parents, spouse and children in the same household, then set its head from the Households view.</p>
      {isNew && (
        <>
          {mode !== 'leader' && <Field label="Prayer cell (optional)"><select name="cellId" defaultValue=""><option value="">Decide later</option>{cells.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>}
          <div className="full">
            <label className="cx-check"><input type="checkbox" name="consent" required /> {mode === 'public' ? 'I am 18 or older and I consent to the church recording these details *' : 'The member or guardian consents to being recorded *'}</label>
            {mode !== 'public' && <label className="cx-check"><input type="checkbox" name="sendInvite" defaultChecked /> Send a portal invitation by email and SMS</label>}
          </div>
        </>
      )}
    </div>
  );
}

