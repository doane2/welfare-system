'use client';
import { useParams } from 'next/navigation';
import { Badge, Empty, Skel } from '../../../components/dx/ui';
import { useApi } from '../../../components/dx/useApi';
import { Card, Hero } from '../../../components/rx/kit';
import { useT } from '../../../lib/i18n';

export default function Verify() {
  const { code } = useParams<{ code: string }>();
  const { t } = useT();
  const s = useApi<any>(`/public/verify/${encodeURIComponent(String(code))}`);
  const d = s.data;
  return (
    <div className="dx">
      <Hero icon={d?.valid ? '✅' : '🔍'} title="Document check" sub="Confirms that a receipt, report, letter or certificate was issued by Crater SDA Church." />
      {s.loading ? <Skel h={160} /> : s.error ? <Empty title={t('We could not check this code')} hint={s.error} /> : !d?.valid ? (
        <Empty title={t('Not recognised')} hint={t('This code does not match any document issued by the church. Check the code or ask the Church Clerk.')} />
      ) : (
        <Card>
          <div className="dx-row"><h3>{d.kind} {d.number}</h3><Badge tone={d.current ? 'ok' : 'bad'}>{d.current ? t('Valid') : t('No longer valid')}</Badge></div>
          {d.note && <p className="mute">{d.note}</p>}
          <table className="dx-table"><tbody>{(d.details as [string, string][]).map(([k, v]) => <tr key={k}><th>{t(k)}</th><td>{v}</td></tr>)}</tbody></table>
          <p className="mute">Names are shortened on purpose. Phone numbers are never shown.</p>
        </Card>
      )}
    </div>
  );
}
