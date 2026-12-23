'use client';
import { useState } from 'react';
import { call, download } from '../../lib/api';
import { Badge, Empty, day, nice } from '../../components/dx/ui';
import { useApi } from '../../components/dx/useApi';
import { Ring } from '../../components/dx/charts';
import { Card, FormDrawer, Hero, Kpis, Load, St, Table, useDo } from '../../components/rx/kit';
import { useT } from '../../lib/i18n';

const PURPOSES: [string, string, string][] = [
  ['RECORDS', 'Keep my membership record', 'Needed for membership, receipts and reports.'],
  ['NOTICES', 'Send me notices', 'SMS and email about meetings, duties and receipts.'],
  ['FOLLOW_UP', 'Contact me for follow-up', 'Visits and calls from my prayer cell or the pastoral team.'],
];

export default function PrivacyCentre() {
  const { t, setLang } = useT();
  const me = useApi<any>('/privacy/me');
  const tr = useApi<any>('/transfers/mine');
  const dd = useApi<any>('/child-dedications/mine');
  const act = useDo(() => { me.reload(); tr.reload(); dd.reload(); });
  const [req, setReq] = useState(false);
  const [out, setOut] = useState(false);
  const [ded, setDed] = useState(false);
  return (
    <div className="dx">
      {act.node}
      <Hero icon="🛡️" title="My data and privacy" sub="See what the church holds about you, choose how it contacts you, and ask for changes.">
        <button className="dx-btn ghost" onClick={() => act.run(() => download('/privacy/export', 'my-church-data.json'), 'Downloaded')}>{t('Download my data')}</button>
        <button className="dx-btn" onClick={() => setReq(true)}>{t('New request')}</button>
      </Hero>
      <Load s={me}>{(d) => !d.member ? <Empty title={t('No member record is linked to this account')} hint="Ask the Church Clerk to link your account." /> : (() => {
        const on = PURPOSES.filter(([p]) => d.consents[p] === true || (p === 'NOTICES' && d.consents[p] === null)).length;
        return (
          <>
            <div className="dx-grid">
              <Card title="Your consent">
                <div className="dx-row" style={{ gap: 16, flexWrap: 'nowrap' }}><Ring value={Math.round((100 * on) / 3)} color="#19c3d9">{on}/3</Ring><p className="mute">Notice version {d.noticeVersion}. Every change is kept as a dated record.</p></div>
                {PURPOSES.map(([p, label, hint]) => {
                  const cur = d.consents[p] === null ? p === 'NOTICES' : d.consents[p];
                  return (
                    <div className="dx-item" key={p}>
                      <div><b>{t(label)}</b><div className="mute">{t(hint)}</div></div>
                      {p === 'RECORDS' ? <Badge tone="ok">{t('Required')}</Badge> :
                        <button className={`dx-btn sm ${cur ? '' : 'ghost'}`} onClick={() => act.run(() => call('/privacy/consent', { purpose: p, granted: !cur }), 'Updated')}>{cur ? t('On') : t('Off')}</button>}
                    </div>
                  );
                })}
              </Card>
              <Card title="How we reach you">
                <div className="dx-item"><b>{t('Language')}</b><span className="dx-row">
                  {(['en', 'sw'] as const).map((l) => <button key={l} className={`dx-btn sm ${d.member.language === l ? '' : 'ghost'}`} onClick={() => act.run(async () => { await call('/privacy/preferences', { language: l, smsOnly: d.member.smsOnly }); setLang(l); }, 'Updated')}>{l === 'en' ? 'English' : 'Kiswahili'}</button>)}
                </span></div>
                <div className="dx-item"><b>{t('SMS only (no email)')}</b>
                  <button className={`dx-btn sm ${d.member.smsOnly ? '' : 'ghost'}`} onClick={() => act.run(() => call('/privacy/preferences', { language: d.member.language, smsOnly: !d.member.smsOnly }), 'Updated')}>{d.member.smsOnly ? t('On') : t('Off')}</button></div>
                <div className="dx-item"><b>{t('Transfer to another church')}</b><button className="dx-btn sm ghost" onClick={() => setOut(true)}>{t('Request')}</button></div>
              </Card>
            </div>
            <Card title="Child dedication">
              <p className="mute">Ask the church to dedicate your child to the Lord. The Church Clerk is alerted at once, and you get the reply here, by SMS and by email.</p>
              {dd.data?.canRequest !== false && <button className="dx-btn" onClick={() => setDed(true)}>{t('Request a child dedication')}</button>}
              <Table rows={(dd.data?.items ?? []) as any[]} empty="No dedication requests yet" cols={[
                ['Ref', (r) => r.requestNo], ['Child', (r) => r.childName], ['Status', (r) => <St s={r.status} />], ['Date', (r) => day(r.scheduledOn)], ['Note', (r) => r.decisionNote ?? '']]} />
            </Card>
            <Card title="My requests">
              <p className="mute">The church aims to reply within {d.dueDays} days.</p>
              <Table rows={d.requests as any[]} empty="No requests yet" cols={[
                ['Ref', (r) => r.requestNo], ['Type', (r) => nice(r.type)], ['Status', (r) => <St s={r.status} />], ['Due', (r) => day(r.dueAt)], ['Reply', (r) => r.response ?? '']]} />
            </Card>
            {(tr.data?.items?.length ?? 0) > 0 && <Card title="My transfer requests">
              <Table rows={tr.data.items as any[]} empty="None" cols={[['Ref', (r) => r.requestNo], ['To', (r) => r.otherChurch], ['Status', (r) => <St s={r.status} />]]} />
            </Card>}
          </>
        );
      })()}</Load>
      <FormDrawer open={req} title="New privacy request" onClose={() => setReq(false)} onDone={me.reload}
        fields={[{ name: 'type', label: 'Request', type: 'select', value: 'ACCESS', options: [['ACCESS', 'See my data'], ['CORRECTION', 'Correct my data'], ['ERASURE', 'Delete my data'], ['RESTRICTION', 'Limit how my data is used'], ['WITHDRAW_CONSENT', 'Withdraw consent']] }, { name: 'details', label: 'Details', type: 'textarea', max: 1000 }]}
        submit={(v) => call('/privacy/requests', v)} />
      <FormDrawer open={ded} title="Request a child dedication" onClose={() => setDed(false)} onDone={dd.reload}
        fields={[
          { name: 'childName', label: 'Child full name', required: true, max: 120 },
          { name: 'childDob', label: 'Child date of birth', type: 'date', required: true },
          { name: 'childGender', label: 'Gender', type: 'select', value: '', options: [['', 'Not stated'], ['Male', 'Male'], ['Female', 'Female']] },
          { name: 'fatherName', label: 'Father name', max: 120 }, { name: 'motherName', label: 'Mother name', max: 120 },
          { name: 'preferredOn', label: 'Preferred date (optional)', type: 'date' },
          { name: 'notes', label: 'Anything the Clerk should know', type: 'textarea', max: 500 },
        ]}
        submit={(v) => call('/child-dedications/request', v)} />
      <FormDrawer open={out} title="Request a transfer out" onClose={() => setOut(false)} onDone={tr.reload}
        fields={[{ name: 'otherChurch', label: 'Church you are joining', required: true, max: 160 }, { name: 'otherChurchContact', label: 'Their contact (optional)', max: 200 }, { name: 'reason', label: 'Reason (optional)', type: 'textarea', max: 500 }]}
        submit={(v) => call('/transfers/self', v)} />
    </div>
  );
}
