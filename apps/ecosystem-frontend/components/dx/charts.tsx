'use client';
import { useEffect, useState, type ReactNode } from 'react';

const useMounted = () => {
  const [on, setOn] = useState(false);
  useEffect(() => { const t = requestAnimationFrame(() => setOn(true)); return () => cancelAnimationFrame(t); }, []);
  return on;
};

/** Radial progress with a soft glow. */
export function Ring({ value, size = 92, stroke = 9, color = '#1d5f8a', children }: { value: number; size?: number; stroke?: number; color?: string; children?: ReactNode }) {
  const on = useMounted();
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, value));
  return (
    <div className="dx-ring" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${v}% complete`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e6edf3" strokeWidth={stroke} />
        <circle className="dx-ring-fg" cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={on ? c * (1 - v / 100) : c} transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ filter: `drop-shadow(0 0 4px ${color}99)` }} />
      </svg>
      <div className="dx-ring-label" style={{ fontSize: size < 80 ? 13 : 16 }}>{children ?? `${v}%`}</div>
    </div>
  );
}

/** Part-to-whole donut with legend. */
export function Donut({ parts, centre }: { parts: { label: string; value: number; color: string }[]; centre?: string }) {
  const total = parts.reduce((t, p) => t + p.value, 0);
  const r = 46, c = 2 * Math.PI * r;
  let acc = 0;
  return (
    <div className="dx-donut">
      <svg viewBox="0 0 120 120" role="img" aria-label="Breakdown chart">
        <circle cx="60" cy="60" r={r} fill="none" stroke="#e6edf3" strokeWidth="14" />
        {total > 0 && parts.filter((p) => p.value > 0).map((p) => {
          const len = (c * p.value) / total;
          const el = <circle key={p.label} cx="60" cy="60" r={r} fill="none" stroke={p.color} strokeWidth="14" strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-acc} transform="rotate(-90 60 60)"><title>{`${p.label}: ${p.value}`}</title></circle>;
          acc += len;
          return el;
        })}
        <text x="60" y="66" textAnchor="middle" fontSize="20" fontWeight="800" fill="#102a43">{centre ?? total}</text>
      </svg>
      <ul className="dx-legend">{parts.map((p) => <li key={p.label}><i style={{ background: p.color }} />{p.label} ({p.value})</li>)}</ul>
    </div>
  );
}

/** Horizontal progress bars. */
export function Bars({ rows }: { rows: { label: string; value: number; color?: string; note?: string }[] }) {
  return (
    <div>
      {rows.map((r) => (
        <div className="dx-bar" key={r.label}>
          <span title={r.label}>{r.label}</span>
          <div><i style={{ width: `${Math.max(2, Math.min(100, r.value))}%`, ...(r.color ? { background: r.color } : {}) }} /></div>
          <b>{r.note ?? `${r.value}%`}</b>
        </div>
      ))}
    </div>
  );
}

/** Grouped vertical columns, for budget versus actual. */
export function Columns({ rows, names, colors, fmt }: { rows: { label: string; values: number[] }[]; names: string[]; colors: string[]; fmt: (n: number) => string }) {
  const max = Math.max(1, ...rows.flatMap((r) => r.values));
  const W = 560, H = 170, gw = W / Math.max(rows.length, 1), bw = Math.min(24, (gw - 14) / names.length);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H + 26}`} role="img" aria-label="Budget comparison">
        {[0.25, 0.5, 0.75, 1].map((f) => <line key={f} x1="0" x2={W} y1={H - H * f} y2={H - H * f} stroke="#e6edf3" />)}
        {rows.map((r, i) => (
          <g key={r.label} transform={`translate(${i * gw + (gw - bw * names.length) / 2},0)`}>
            {r.values.map((v, j) => { const h = (v / max) * H; return <rect key={j} x={j * bw} y={H - h} width={bw - 2} height={h} rx="3" fill={colors[j]}><title>{`${r.label}, ${names[j]}: ${fmt(v)}`}</title></rect>; })}
            <text x={(bw * names.length) / 2} y={H + 17} fontSize="11" textAnchor="middle" fill="#5b6b7b">{r.label.slice(0, 12)}</text>
          </g>
        ))}
      </svg>
      <ul className="dx-legend">{names.map((n, j) => <li key={n}><i style={{ background: colors[j] }} />{n}</li>)}</ul>
    </div>
  );
}

/** Twelve-month intensity strip: how busy each month is. */
export function MonthHeat({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return (
    <div className="dx-heat" role="img" aria-label="Activities per month">
      {values.map((v, i) => <div key={i} title={`${names[i]}: ${v}`} style={{ background: `rgba(25,195,217,${v ? 0.15 + 0.75 * (v / max) : 0.06})` }}>{v || ''}</div>)}
      {names.map((n) => <small key={n}>{n}</small>)}
    </div>
  );
}

/** Vertical timeline for milestones. */
export function Timeline({ items }: { items: { key: string; title: string; sub: string; color: string }[] }) {
  return (
    <ul className="dx-line">
      {items.map((i) => <li key={i.key} style={{ ['--c' as any]: i.color }}><b>{i.title}</b><small>{i.sub}</small></li>)}
    </ul>
  );
}