'use client'
import { useEffect, useState } from 'react'
import type { Portion } from '../../../lib/tallySite'

// 8 sponsorship portions grouped by screen. Each tile fills from the bottom as money is allocated.
export default function PortionGrid({ portions }: { portions: Portion[] }) {
  const [ready, setReady] = useState(false)
  useEffect(() => { const t = setTimeout(() => setReady(true), 250); return () => clearTimeout(t) }, [])

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
      {[1, 2].map((s) => {
        const items = portions.filter((p) => p.screen === s)
        const adopted = items.filter((p) => p.adopted).length
        return (
          <div key={s} className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm font-semibold text-gray-800">Screen {s}</p>
              <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">{adopted}/{items.length} adopted</span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {items.map((p) => (
                <div key={p.number} title={`Portion ${p.number}: ${p.percent}%`} className="relative aspect-[3/4] overflow-hidden rounded-lg border border-gray-200 bg-[#f5f6f8] transition duration-300 hover:scale-105">
                  <div
                    className="absolute inset-x-0 bottom-0"
                    style={{ height: ready ? `${p.percent}%` : '0%', transition: 'height 1.4s cubic-bezier(.22,.8,.3,1)', background: 'linear-gradient(180deg,#f0d08a,#d9a441 55%,#247a58)' }}
                  />
                  <div className="relative z-10 flex h-full flex-col items-center justify-center gap-0.5">
                    <span className="rounded-full bg-white/85 px-2 py-0.5 text-xs font-bold text-gray-800">{p.number}</span>
                    <span className="rounded bg-white/85 px-1 text-[10px] font-semibold text-gray-700">{p.adopted ? 'Adopted' : `${Math.round(p.percent)}%`}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}