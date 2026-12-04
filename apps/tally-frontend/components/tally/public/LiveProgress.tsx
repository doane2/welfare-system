'use client'
import { Check } from 'lucide-react'
import GlowProgressBar from '../charts/GlowProgressBar'
import KpiCard from '../charts/KpiCard'
import Section, { Heading } from './Section'
import Reveal from './Reveal'
import CountUp from './CountUp'
import { formatKsh, formatDateTime } from '../../../lib/format'
import { SECTION_BG, type PublicSummary } from '../../../lib/tallySite'

export default function LiveProgress({ data, failed }: { data: PublicSummary | null; failed: boolean }) {
  const m = data?.milestone
  const days = m?.deadline ? Math.ceil((new Date(m.deadline).getTime() - Date.now()) / 86400000) : null

  let milestoneValue = ''
  let milestoneSub = ''
  if (m) {
    milestoneValue = m.reached ? 'Reached' : formatKsh(m.remaining)
    milestoneSub = m.reached ? `${m.percent}% milestone achieved` : `to reach the ${m.percent}% milestone`
    if (!m.reached && days !== null && days > 0) milestoneSub += ` - ${days} day${days === 1 ? '' : 's'} left`
  }

  const marks = data ? Array.from(new Set([data.milestone.percent, 50, 75, 100])).sort((a, b) => a - b) : []

  return (
    <Section id="progress" tone="soft" bg={SECTION_BG.progress}>
      <Heading
        eyebrow="Live Progress"
        title="Our progress. Our collective impact."
        intro="Every contribution brings us closer to achieving this mission. Follow our fundraising journey and see how far we have come as one church family."
      />

      <Reveal variant="zoom-in">
        <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8">
          {!data && !failed && (
            <div className="animate-pulse space-y-4">
              <div className="h-10 w-56 rounded bg-gray-200" />
              <div className="h-6 w-full rounded-full bg-gray-200" />
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {[0, 1, 2, 3].map((i) => <div key={i} className="h-20 rounded-2xl bg-gray-100" />)}
              </div>
            </div>
          )}
          {failed && !data && <p className="text-center text-sm text-gray-500">Figures are temporarily unavailable. Please check back shortly.</p>}

          {data && (
            <>
              <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-xs uppercase tracking-wide text-gray-500">Total verified contributions</p>
                  <p className="text-4xl font-bold text-[#247a58]"><CountUp value={data.collected} format={(n) => formatKsh(n)} /></p>
                </div>
                <p className="text-5xl font-bold text-[#d9a441]"><CountUp value={data.percent} format={(n) => `${Math.round(n * 10) / 10}%`} /></p>
              </div>

              <GlowProgressBar percent={data.percent} milestonePercent={data.milestone.percent} height={26} />

              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {marks.map((mk) => {
                  const reached = data.percent >= mk
                  return (
                    <span key={mk} className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition ${reached ? 'bg-[#247a58] text-white' : 'bg-gray-100 text-gray-500'}`}>
                      {reached && <Check size={12} />} {mk}%
                    </span>
                  )
                })}
              </div>

              {data.overTarget && (
                <p className="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-center text-sm font-semibold text-emerald-800">Target reached. Thank you, Crater family!</p>
              )}

              <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
                <KpiCard label="Remaining" value={formatKsh(data.remaining)} tone="green" />
                <KpiCard label="Target" value={formatKsh(data.target)} tone="gray" />
                <KpiCard label="Verified contributors" value={String(data.contributorCount)} sub="and counting" tone="green" />
                <KpiCard label={`${data.milestone.percent}% milestone`} value={milestoneValue} sub={milestoneSub} tone="gold" />
              </div>

              <p className="mt-5 text-center text-[11px] text-gray-400">
                {data.lastUpdated ? `Last updated ${formatDateTime(data.lastUpdated)}` : 'Be the first to give'}
              </p>
            </>
          )}
        </div>
      </Reveal>
    </Section>
  )
}