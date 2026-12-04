'use client'
import { useEffect, useState } from 'react'

// Animated glowing progress bar (white / warm gold / green). Reused on the public portal.
export default function GlowProgressBar({ percent, milestonePercent, height = 22, onDark = false }: { percent: number; milestonePercent?: number; height?: number; onDark?: boolean }) {
  const [w, setW] = useState(0)
  useEffect(() => {
    const t = setTimeout(() => setW(Math.max(0, Math.min(100, percent))), 120)
    return () => clearTimeout(t)
  }, [percent])

  return (
    <div>
      <div className="relative w-full rounded-full border border-gray-200 bg-white shadow-inner" style={{ height }}>
        <div
          className="tally-glow h-full rounded-full"
          style={{
            width: `${w}%`,
            transition: 'width 1.4s cubic-bezier(.22,.8,.3,1)',
            background: 'linear-gradient(90deg,#fff7e0 0%,#f0d08a 25%,#d9a441 55%,#247a58 100%)',
          }}
        />
        {milestonePercent ? (
          <div className="absolute top-0 h-full w-0.5 bg-gray-400/70" style={{ left: `${milestonePercent}%` }} />
        ) : null}
      </div>
      {milestonePercent ? (
        <div className={`relative mt-1 h-4 text-[11px] ${onDark ? 'text-white/85' : 'text-gray-500'}`}>
          <span className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${milestonePercent}%` }}>{milestonePercent}% milestone</span>
        </div>
      ) : null}
    </div>
  )
}