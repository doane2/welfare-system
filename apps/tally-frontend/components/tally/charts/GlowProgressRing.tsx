'use client'
import { useEffect, useState } from 'react'
import CountUp from '../public/CountUp'

// Radial gauge with a glowing arc and a tick marking the milestone.
export default function GlowProgressRing({ percent, milestonePercent, size = 230 }: { percent: number; milestonePercent?: number; size?: number }) {
  const [p, setP] = useState(0)
  useEffect(() => { const t = setTimeout(() => setP(Math.max(0, Math.min(100, percent))), 150); return () => clearTimeout(t) }, [percent])

  const stroke = 20
  const r = (size - stroke) / 2 - 10
  const c = 2 * Math.PI * r
  const cx = size / 2
  const tick = (pc: number, len: number) => {
    const a = (pc / 100) * 2 * Math.PI - Math.PI / 2
    return { x1: cx + (r - len) * Math.cos(a), y1: cx + (r - len) * Math.sin(a), x2: cx + (r + len) * Math.cos(a), y2: cx + (r + len) * Math.sin(a) }
  }
  const m = milestonePercent ? tick(milestonePercent, stroke / 2 + 4) : null

  return (
    <div className="relative mx-auto" style={{ width: size, maxWidth: '100%', aspectRatio: '1 / 1' }}>
      <svg className="block h-full w-full" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${percent}% of target achieved`}>
        <defs>
          <linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#f0d08a" /><stop offset="55%" stopColor="#d9a441" /><stop offset="100%" stopColor="#247a58" />
          </linearGradient>
          <filter id="ringGlow" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="4" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
        </defs>
        <circle cx={cx} cy={cx} r={r} fill="none" stroke="#eceff3" strokeWidth={stroke} />
        <circle
          cx={cx} cy={cx} r={r} fill="none" stroke="url(#ringGrad)" strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - p / 100)} transform={`rotate(-90 ${cx} ${cx})`} filter="url(#ringGlow)"
          style={{ transition: 'stroke-dashoffset 1.6s cubic-bezier(.22,.8,.3,1)' }}
        />
        {m && <line {...m} stroke="#374151" strokeWidth={3} strokeLinecap="round" />}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <p className="text-3xl font-extrabold text-[#247a58] sm:text-4xl"><CountUp value={percent} format={(n) => `${Math.round(n * 10) / 10}%`} /></p>
        <p className="text-xs uppercase tracking-wide text-gray-500">of target</p>
        {milestonePercent ? <p className="mt-1 text-[11px] font-semibold text-gray-500">| {milestonePercent}% milestone</p> : null}
      </div>
    </div>
  )
}