'use client'
import { useEffect, useState } from 'react'
import { FileText } from 'lucide-react'
import Section, { Heading } from './Section'
import Reveal from './Reveal'
import KpiCard from '../charts/KpiCard'
import { getPublicUpdates } from '../../../lib/tallyApi'
import { formatKsh, formatDate } from '../../../lib/format'
import { SECTION_BG } from '../../../lib/tallySite'

export default function WeeklyUpdates() {
  const [items, setItems] = useState<any[]>([])
  const [latestReport, setLatestReport] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let on = true
    getPublicUpdates()
      .then((r) => { if (on) { setItems(r.data.items || []); setLatestReport(r.data.latestReport || null) } })
      .catch(() => { if (on) setFailed(true) })
      .finally(() => { if (on) setLoading(false) })
    return () => { on = false }
  }, [])

  const latest = items[0]
  const older = items.slice(1, 4)
  const s = latest?.stats

  return (
    <Section id="updates" bg={SECTION_BG.updates}>
      <Heading
        eyebrow="Weekly updates"
        title="Our journey, one week at a time."
        intro="See how the mission is progressing, what we have achieved and what comes next."
      />

      {loading && (
        <div className="animate-pulse space-y-4 rounded-2xl border border-gray-200 bg-white p-8 shadow-sm">
          <div className="h-6 w-48 rounded bg-gray-200" />
          <div className="h-20 rounded bg-gray-100" />
        </div>
      )}

      {!loading && (failed || !latest) && (
        <p className="rounded-2xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500 shadow-sm">
          {failed ? 'Updates are temporarily unavailable. Please check back shortly.' : 'Our first weekly update will be posted soon.'}
        </p>
      )}

      {latest && (
        <Reveal variant="zoom-in">
          <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#d9a441]">Weekly mission update</p>
            <h3 className="mt-1 text-xl font-bold text-gray-900 sm:text-2xl">{latest.title}</h3>
            <p className="mt-1 text-xs text-gray-500">Week ending {formatDate(latest.weekEnding)}</p>

            <blockquote className="mt-4 whitespace-pre-line border-l-4 border-[#d9a441] pl-4 text-sm italic text-gray-700 sm:text-base">{latest.message}</blockquote>

            {(latest.milestone || (s && s.milestonesAchieved.length > 0)) && (
              <p className="mt-4 inline-block rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
                Milestone: {latest.milestone || `${s.milestonesAchieved.join('%, ')}% reached this week`}
              </p>
            )}

            {s && (
              <>
                <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <KpiCard label="Total verified" value={formatKsh(s.collected)} tone="green" />
                  <KpiCard label="New this week" value={formatKsh(s.newTotal)} sub={`${s.newCount} contribution${s.newCount === 1 ? '' : 's'}`} tone="gold" />
                  <KpiCard label="Progress" value={`${s.percent}%`} tone="green" />
                  <KpiCard label="Week ending" value={formatDate(latest.weekEnding)} tone="gray" />
                </div>

                <div className="mt-6 grid gap-3 sm:grid-cols-2">
                  {s.departments.map((d: any) => (
                    <div key={d.label}>
                      <div className="mb-1 flex justify-between text-xs">
                        <span className="font-semibold text-gray-700">{d.label}</span>
                        <span className="text-gray-500">{d.percent}%{d.newThisWeek > 0 ? ` · +${formatKsh(d.newThisWeek)} this week` : ''}</span>
                      </div>
                      <div className="h-2.5 overflow-hidden rounded-full bg-gray-200">
                        <div className="h-full rounded-full bg-[#247a58] transition-all duration-700" style={{ width: `${Math.min(100, d.percent)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </Reveal>
      )}

      {older.length > 0 && (
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {older.map((u, i) => (
            <Reveal key={u.id} variant="up" delay={i * 80}>
              <div className="h-full rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#247a58]">Week ending {formatDate(u.weekEnding)}</p>
                <p className="mt-1 text-sm font-bold text-gray-900">{u.title}</p>
                <p className="mt-2 line-clamp-4 whitespace-pre-line text-sm text-gray-600">{u.message}</p>
                {u.stats && <p className="mt-3 text-xs text-gray-500">Total verified {formatKsh(u.stats.collected)} ({u.stats.percent}%)</p>}
              </div>
            </Reveal>
          ))}
        </div>
      )}

      {latestReport && (
        <div className="mt-8 text-center">
          <a
            href="/api/tally/public/report/latest.pdf"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-lg bg-[#247a58] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:scale-105 hover:bg-[#1d6347]"
          >
            <FileText size={16} /> View latest fundraising report
          </a>
          <p className="mt-2 text-[11px] text-gray-500">Week ending {formatDate(latestReport.weekEnding)}. Totals only, no personal details.</p>
        </div>
      )}
    </Section>
  )
}