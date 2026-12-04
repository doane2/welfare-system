'use client'
import { useEffect, useState } from 'react'
import Section, { Heading } from './Section'
import Reveal from './Reveal'
import GlowProgressBar from '../charts/GlowProgressBar'
import { formatKsh, formatDate } from '../../../lib/format'
import { FALLBACK_MILESTONE_AMOUNT, SECTION_BG, type PublicSummary } from '../../../lib/tallySite'

function Unit({ v, l }: { v: number; l: string }) {
  return (
    <div className="rounded-xl bg-white/10 px-3 py-3 text-center backdrop-blur">
      <p className="text-3xl font-bold text-[#f0d08a] tabular-nums">{String(v).padStart(2, '0')}</p>
      <p className="text-[11px] uppercase tracking-wide text-white/70">{l}</p>
    </div>
  )
}

function Countdown({ deadline }: { deadline: string }) {
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  if (now === null) return null
  const diff = new Date(deadline).getTime() - now
  if (diff <= 0) return <p className="text-center text-sm font-semibold text-white/80">The 14-day offer period has ended.</p>
  const d = Math.floor(diff / 86400000)
  const h = Math.floor((diff % 86400000) / 3600000)
  const m = Math.floor((diff % 3600000) / 60000)
  const s = Math.floor((diff % 60000) / 1000)
  return (
    <div>
      <p className="mb-2 text-center text-xs font-semibold uppercase tracking-widest text-white/70">Offer ends {formatDate(deadline)}</p>
      <div className="grid grid-cols-4 gap-2"><Unit v={d} l="Days" /><Unit v={h} l="Hours" /><Unit v={m} l="Mins" /><Unit v={s} l="Secs" /></div>
    </div>
  )
}

export default function Challenge35({ data }: { data: PublicSummary | null }) {
  const amount = data?.milestone.amount ?? FALLBACK_MILESTONE_AMOUNT
  const pctLabel = data?.milestone.percent ?? 35
  const target = data?.target ?? 956000
  const progress = data && amount > 0 ? Math.min(100, Math.round((data.collected / amount) * 1000) / 10) : 0
  const deadline = data?.milestone.deadline

  return (
    <Section id="challenge" tone="dark" bg={SECTION_BG.challenge}>
      <Heading dark eyebrow="The 35% challenge" title={`${pctLabel}% can unlock the next step!`} intro="We have an opportunity to begin installation and commissioning while the church continues settling the outstanding balance." />

      <div className="grid items-center gap-8 lg:grid-cols-2">
        <Reveal variant="left">
          <div>
            <p className="text-white/85">Our immediate milestone is to raise {pctLabel}% of the total project cost within the agreed 14-day offer period. Every contribution takes us closer to unlocking the installation arrangement.</p>
            <div className="mt-5 rounded-2xl border border-[#d9a441]/60 bg-white/5 p-5">
              <p className="text-xs font-semibold uppercase tracking-widest text-[#f0d08a]">Initial fundraising milestone</p>
              <p className="mt-1 text-4xl font-extrabold text-[#d9a441]">{formatKsh(amount)}</p>
              <p className="text-sm text-white/70">{pctLabel}% of our {formatKsh(target)} target</p>
            </div>
            <a href="#give" className="mt-6 inline-block rounded-lg bg-[#d9a441] px-7 py-3 text-sm font-bold text-[#0f2a1f] shadow-lg transition hover:scale-105 hover:bg-[#e6b653]">Help us reach {pctLabel}%</a>
            <p className="mt-4 text-xs text-white/60">Installation arrangements are as approved by church leadership and are subject to the supplier&apos;s agreement.</p>
          </div>
        </Reveal>

        <Reveal variant="right" delay={120}>
          <div className="space-y-5 rounded-2xl bg-white/95 p-6 text-gray-900 shadow-2xl">
            <div>
              <div className="mb-2 flex items-end justify-between">
                <p className="text-sm font-semibold text-gray-800">Progress to the {pctLabel}% milestone</p>
                <p className="text-2xl font-bold text-[#d9a441]">{progress}%</p>
              </div>
              <GlowProgressBar percent={progress} height={20} />
              {data && <p className="mt-1 text-xs text-gray-500">{data.milestone.reached ? 'Milestone reached. Thank you!' : `${formatKsh(data.milestone.remaining)} still needed`}</p>}
            </div>
            {deadline && (
              <div className="rounded-xl bg-[#0f2a1f] p-4"><Countdown deadline={deadline} /></div>
            )}
          </div>
        </Reveal>
      </div>
    </Section>
  )
}