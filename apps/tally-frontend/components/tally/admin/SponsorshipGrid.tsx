'use client'
import { useEffect, useState } from 'react'
import Reveal from '../public/Reveal'
import { formatKsh } from '../../../lib/format'

// Two screens x four portions. Tiles fill from the bottom as money is assigned. Click a tile to manage it.
export default function SponsorshipGrid({ units, onSelect }: { units: any[]; onSelect: (number: number) => void }) {
  const [ready, setReady] = useState(false)
  useEffect(() => { const t = setTimeout(() => setReady(true), 200); return () => clearTimeout(t) }, [])

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      {[1, 2].map((s) => {
        const items = units.filter((u) => u.screen === s)
        const raised = items.reduce((a, u) => a + u.raised, 0)
        const target = items.reduce((a, u) => a + u.target, 0)
        const adopted = items.filter((u) => u.adopted).length
        return (
          <Reveal key={s} variant={s === 1 ? 'left' : 'right'}>
            <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-gray-900">Screen {s}</p>
                  <p className="text-xs text-gray-500">{formatKsh(raised)} of {formatKsh(target)}</p>
                </div>
                <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">{adopted}/{items.length} adopted</span>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {items.map((u) => (
                  <button
                    key={u.id} type="button" onClick={() => onSelect(u.number)}
                    className="relative aspect-[3/4] overflow-hidden rounded-xl border border-gray-200 bg-[#f5f6f8] text-left transition duration-300 hover:scale-105 hover:border-[#d9a441] hover:shadow-md focus:outline-none focus:ring-2 focus:ring-[#247a58]/40"
                  >
                    <div className="absolute inset-x-0 bottom-0" style={{ height: ready ? `${u.percent}%` : '0%', transition: 'height 1.4s cubic-bezier(.22,.8,.3,1)', background: 'linear-gradient(180deg,#f0d08a,#d9a441 55%,#247a58)' }} />
                    <div className="relative z-10 flex h-full flex-col items-center justify-between p-2 text-center">
                      <span className="rounded-full bg-white/90 px-2.5 py-0.5 text-sm font-bold text-gray-800">{u.number}</span>
                      <div className="w-full space-y-0.5">
                        <p className="truncate rounded bg-white/90 px-1 text-[10px] font-semibold text-gray-700">{u.sponsorName || 'No sponsor yet'}</p>
                        <p className="rounded bg-white/90 px-1 text-[10px] font-bold text-gray-800">{u.adopted ? 'Adopted' : `${Math.round(u.percent)}%`}</p>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </Reveal>
        )
      })}
    </div>
  )
}