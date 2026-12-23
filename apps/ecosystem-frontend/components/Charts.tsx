'use client';
import { useId } from 'react';

export type Slice = { label: string; value: number; color: string };
const DAY = 864e5;

export function Donut({ data: given, parts, center, sub, size = 150 }: { data?: Slice[]; parts?: Slice[]; center?: string | number; sub?: string; size?: number }) {
  const data = given ?? parts ?? [];
  const total = data.reduce((t, d) => t + d.value, 0);
  const r = 52, c = 2 * Math.PI * r;
  let off = 0;
  return (
    <div className="gx-donut">
      <svg viewBox="0 0 140 140" style={{ width: size }} role="img" aria-label={data.map((d) => `${d.label} ${d.value}`).join(', ') || 'No data'}>
        <circle cx="70" cy="70" r={r} fill="none" stroke="#e6edf3" strokeWidth="16" />
        {total > 0 && data.filter((d) => d.value > 0).map((d) => {
          const len = (d.value / total) * c;
          const el = <circle key={d.label} cx="70" cy="70" r={r} fill="none" stroke={d.color} strokeWidth="16" strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-off} transform="rotate(-90 70 70)" />;
          off += len;
          return el;
        })}
        <text x="70" y="72" textAnchor="middle" fontSize="26" fontWeight="800" fill="#102a43">{center ?? total}</text>
        {sub && <text x="70" y="90" textAnchor="middle" fontSize="10" fill="#627d98">{sub}</text>}
      </svg>
      <ul className="gx-legend">{data.map((d) => <li key={d.label}><i style={{ background: d.color }} />{d.label}<b>{d.value}</b></li>)}</ul>
    </div>
  );
}

export function AreaChart({ labels, series, height = 190 }: { labels: string[]; series: { name: string; color: string; values: number[] }[]; height?: number }) {
  const uid = useId().replace(/:/g, '');
  const W = 560, H = height, P = { l: 26, r: 10, t: 12, b: 24 };
  const top = Math.max(4, Math.ceil(Math.max(1, ...series.flatMap((s) => s.values)) / 4) * 4);
  const x = (i: number) => P.l + (labels.length > 1 ? (i * (W - P.l - P.r)) / (labels.length - 1) : 0);
  const y = (v: number) => H - P.b - (v / top) * (H - P.t - P.b);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Trend chart">
        <defs>
          {series.map((s, i) => (
            <linearGradient key={s.name} id={`${uid}-${i}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity=".35" />
              <stop offset="100%" stopColor={s.color} stopOpacity="0" />
            </linearGradient>
          ))}
        </defs>
        {[0, top / 2, top].map((t) => (
          <g key={t}>
            <line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} stroke="#e6edf3" />
            <text x={P.l - 6} y={y(t) + 3} textAnchor="end" fontSize="10" fill="#627d98">{t}</text>
          </g>
        ))}
        {series.map((s, i) => {
          const pts = s.values.map((v, k) => `${x(k)},${y(v)}`);
          return (
            <g key={s.name}>
              <path d={`M${pts.join(' L')} L${x(s.values.length - 1)},${y(0)} L${x(0)},${y(0)} Z`} fill={`url(#${uid}-${i})`} />
              <path d={`M${pts.join(' L')}`} fill="none" stroke={s.color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
              {s.values.map((v, k) => <circle key={k} cx={x(k)} cy={y(v)} r="3" fill="#fff" stroke={s.color} strokeWidth="2"><title>{`${labels[k]}: ${v} ${s.name}`}</title></circle>)}
            </g>
          );
        })}
        {labels.map((l, i) => <text key={i} x={x(i)} y={H - 7} textAnchor="middle" fontSize="10" fill="#627d98">{l}</text>)}
      </svg>
      <ul className="gx-legend row">{series.map((s) => <li key={s.name}><i style={{ background: s.color }} />{s.name}</li>)}</ul>
    </div>
  );
}

export function Columns({ labels, values, color = '#1d5f8a', height = 170 }: { labels: string[]; values: number[]; color?: string; height?: number }) {
  const W = 560, H = height, P = { l: 24, r: 8, t: 10, b: 24 };
  const top = Math.max(4, Math.ceil(Math.max(1, ...values) / 2) * 2);
  const bw = (W - P.l - P.r) / values.length;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Column chart">
      {[0, top / 2, top].map((t) => {
        const yy = H - P.b - (t / top) * (H - P.t - P.b);
        return <g key={t}><line x1={P.l} x2={W - P.r} y1={yy} y2={yy} stroke="#e6edf3" /><text x={P.l - 6} y={yy + 3} textAnchor="end" fontSize="10" fill="#627d98">{t}</text></g>;
      })}
      {values.map((v, i) => {
        const h = (v / top) * (H - P.t - P.b);
        return (
          <g key={i}>
            <rect x={P.l + i * bw + bw * 0.2} y={H - P.b - h} width={bw * 0.6} height={Math.max(h, 0)} rx="4" fill={color}><title>{`${labels[i]}: ${v}`}</title></rect>
            <text x={P.l + i * bw + bw / 2} y={H - 8} textAnchor="middle" fontSize="10" fill="#627d98">{labels[i]}</text>
          </g>
        );
      })}
    </svg>
  );
}

export function HBars({ rows, max, suffix = '' }: { rows: { label: string; value: number; color?: string }[]; max?: number; suffix?: string }) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="gx-hbars">
      {rows.map((r) => (
        <div key={r.label} className="gx-hbar">
          <span title={r.label}>{r.label}</span>
          <div><i style={{ width: `${Math.min(100, (r.value / top) * 100)}%`, background: r.color ?? '#1d5f8a' }} /></div>
          <b>{r.value}{suffix}</b>
        </div>
      ))}
    </div>
  );
}

export function Ring({ value, label, color = '#2f9e6f' }: { value: number; label: string; color?: string }) {
  const r = 34, c = 2 * Math.PI * r;
  return (
    <div className="gx-ring">
      <svg viewBox="0 0 90 90" role="img" aria-label={`${label} ${value}%`}>
        <circle cx="45" cy="45" r={r} fill="none" stroke="#e6edf3" strokeWidth="9" />
        <circle cx="45" cy="45" r={r} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${(c * Math.min(100, value)) / 100} ${c}`} transform="rotate(-90 45 45)" />
        <text x="45" y="50" textAnchor="middle" fontSize="17" fontWeight="800" fill="#102a43">{value}%</text>
      </svg>
      <span>{label}</span>
    </div>
  );
}

export function StackedBar({ segments }: { segments: Slice[] }) {
  const total = segments.reduce((t, s) => t + s.value, 0);
  return (
    <div>
      <div className="gx-stack" role="img" aria-label={segments.map((s) => `${s.label} ${s.value}`).join(', ') || 'No data'}>
        {total ? segments.filter((s) => s.value > 0).map((s) => <i key={s.label} style={{ flex: s.value, background: s.color }} title={`${s.label}: ${s.value}`} />) : <i style={{ flex: 1, background: '#e6edf3' }} />}
      </div>
      <ul className="gx-legend row">{segments.map((s) => <li key={s.label}><i style={{ background: s.color }} />{s.label}<b>{s.value}</b></li>)}</ul>
    </div>
  );
}

export function Timeline({ rows }: { rows: { label: string; start: string; end: string | null; color: string; faded?: boolean; note?: string }[] }) {
  if (!rows.length) return <p className="gx-empty">No terms recorded yet.</p>;
  const now = Date.now();
  const ends = rows.map((r) => (r.end ? +new Date(r.end) : now + 150 * DAY));
  const min = Math.min(...rows.map((r) => +new Date(r.start)), now - 30 * DAY);
  const max = Math.max(...ends, now + 30 * DAY);
  const W = 640, L = 160, RH = 26, H = rows.length * RH + 28;
  const x = (t: number) => L + ((t - min) / (max - min)) * (W - L - 10);
  const ticks = [0, 1, 2, 3, 4].map((i) => min + ((max - min) * i) / 4);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Committee term timeline">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={x(t)} x2={x(t)} y1="0" y2={H - 18} stroke="#e6edf3" />
          <text x={x(t)} y={H - 5} textAnchor="middle" fontSize="10" fill="#627d98">{new Date(t).toLocaleDateString('en-GB', { month: 'short', year: '2-digit' })}</text>
        </g>
      ))}
      {rows.map((r, i) => {
        const s = x(+new Date(r.start)), e = x(ends[i]);
        return (
          <g key={i}>
            <text x="0" y={i * RH + 17} fontSize="11" fill="#102a43">{r.label.length > 24 ? `${r.label.slice(0, 23)}...` : r.label}</text>
            <rect x={s} y={i * RH + 6} width={Math.max(4, e - s)} height="14" rx="7" fill={r.color} opacity={r.faded ? 0.35 : 0.95}><title>{r.note ?? r.label}</title></rect>
            {!r.end && <text x={Math.min(e + 3, W - 28)} y={i * RH + 17} fontSize="10" fill="#627d98">open</text>}
          </g>
        );
      })}
      <line x1={x(now)} x2={x(now)} y1="0" y2={H - 18} stroke="#d64545" strokeDasharray="4 3"><title>Today</title></line>
    </svg>
  );
}

export const Bars = HBars;
export const Area = ({ points }: { points: { label: string; value: number }[] }) => (
  <AreaChart labels={points.map((p) => p.label)} series={[{ name: 'present', color: '#1d5f8a', values: points.map((p) => p.value) }]} />
);
