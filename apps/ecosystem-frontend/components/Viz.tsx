'use client';
import { useId } from 'react';
import { Icon } from './Icon';

export function Sparkline({ values, color = '#19c3d9', w = 110, h = 34 }: { values: number[]; color?: string; w?: number; h?: number }) {
  const uid = useId().replace(/:/g, '');
  if (values.length < 2) return null;
  const max = Math.max(...values), min = Math.min(...values, 0), span = max - min || 1;
  const step = w / (values.length - 1);
  const pts = values.map((v, i) => `${(i * step).toFixed(1)},${(h - 4 - ((v - min) / span) * (h - 8)).toFixed(1)}`);
  return (
    <svg className="spark" viewBox={`0 0 ${w} ${h}`} style={{ width: w, height: h }} aria-hidden="true">
      <defs><linearGradient id={uid} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity=".35" /><stop offset="100%" stopColor={color} stopOpacity="0" /></linearGradient></defs>
      <path d={`M${pts.join(' L')} L${w},${h} L0,${h} Z`} fill={`url(#${uid})`} />
      <path d={`M${pts.join(' L')}`} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Stat({ label, value, hint, color = '#19c3d9', spark, icon }: { label: string; value: React.ReactNode; hint?: string; color?: string; spark?: number[]; icon?: string }) {
  return (
    <div className="rd-stat" style={{ ['--c' as any]: color }}>
      <div className="rd-stat-top"><span>{label}</span>{icon && <span className="rd-stat-ico"><Icon name={icon} size={18} /></span>}</div>
      <b>{value}</b>
      {hint && <small>{hint}</small>}
      {spark && <Sparkline values={spark} color={color} />}
    </div>
  );
}

export function Gauge({ value, label, color = '#19c3d9' }: { value: number; label: string; color?: string }) {
  const v = Math.max(0, Math.min(100, value)), len = Math.PI * 50;
  return (
    <div className="rd-gauge">
      <svg viewBox="0 0 120 70" style={{ width: '100%', maxWidth: 200 }} role="img" aria-label={`${label} ${v}%`}>
        <path d="M10 60A50 50 0 0 1 110 60" fill="none" stroke="#e6edf3" strokeWidth="10" strokeLinecap="round" />
        <path d="M10 60A50 50 0 0 1 110 60" fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(len * v) / 100} ${len}`} style={{ filter: `drop-shadow(0 0 4px ${color}88)` }} />
        <text x="60" y="56" textAnchor="middle" fontSize="20" fontWeight="800" fill="#102a43">{v}%</text>
      </svg>
      <span>{label}</span>
    </div>
  );
}

export function Funnel({ rows }: { rows: { label: string; value: number; color: string }[] }) {
  const top = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div>
      {rows.map((r) => (
        <div key={r.label} className="rd-fun-row">
          <span>{r.label}</span>
          <div><i style={{ width: `${Math.max(8, (r.value / top) * 100)}%`, background: r.color }}>{r.value}</i></div>
        </div>
      ))}
    </div>
  );
}