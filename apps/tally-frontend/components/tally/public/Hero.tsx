'use client'
import { ChevronDown } from 'lucide-react'
import GlowProgressBar from '../charts/GlowProgressBar'
import Reveal from './Reveal'
import { useEffect, useState } from 'react'
import CountUp from './CountUp'
import { formatKsh } from '../../../lib/format'
import { HERO_IMAGE, type PublicSummary } from '../../../lib/tallySite'

const TITLE = "Let's Light Up Crater!"
const SPLIT = 6 // "Let's " stays white; the rest glows

// Types the heading out. The not-yet-typed remainder is rendered invisibly so the layout never jumps.
function HeroTitle() {
  const [n, setN] = useState(0)

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setN(TITLE.length); return }
    let i = 0
    let timer: ReturnType<typeof setInterval> | undefined
    const start = setTimeout(() => {
      timer = setInterval(() => {
        i += 1
        setN(i)
        if (i >= TITLE.length && timer) clearInterval(timer)
      }, 70)
    }, 300)
    return () => { clearTimeout(start); if (timer) clearInterval(timer) }
  }, [])

  return (
    <>
      <span className="sr-only">{TITLE}</span>
      <span aria-hidden>
        <span>{TITLE.slice(0, Math.min(n, SPLIT))}</span>
        {n > SPLIT && <span className="tally-title-glow">{TITLE.slice(SPLIT, n)}</span>}
        <span className="invisible">{TITLE.slice(n)}</span>
      </span>
    </>
  )
}

export default function Hero({ data, failed }: { data: PublicSummary | null; failed: boolean }) {
  return (
    <section id="home" className="relative isolate scroll-mt-16 overflow-hidden bg-[#0f2a1f] text-white">
      <div className="absolute inset-0 -z-10" aria-hidden>
        <div className="tally-kenburns absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url("${HERO_IMAGE}")` }} />
        <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-black/55 to-[#0f2a1f]/95" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#0f2a1f]/70 to-transparent" />
      </div>

      <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-24 pt-14 sm:pt-20 lg:grid-cols-[1.25fr_1fr] lg:gap-12 lg:pb-28 lg:pt-24">
        <div>
          <Reveal variant="down"><div className="mb-4 h-1 w-16 rounded-full bg-[#d9a441]" /></Reveal>
          <Reveal variant="down" delay={100}>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#f0d08a]">One Church. One Mission.</p>
          </Reveal>

          <h1 className="mt-3 text-5xl font-extrabold leading-snug text-white sm:text-6xl lg:text-7xl">
            <HeroTitle />
          </h1>

          <Reveal variant="pop" delay={900}>
            <p className="mt-5 max-w-xl text-base text-white/90 sm:text-lg">
              Join us in installing two P2.5 indoor LED display screens in our sanctuary, each 2.50 m by 1.41 m, so that every worshipper can clearly see the Word, the hymns and the life of our church.
            </p>
          </Reveal>

          <Reveal variant="pop" delay={1100}>
            <div className="mt-7 flex flex-wrap gap-3">
              <a href="#give" className="rounded-lg bg-[#247a58] px-6 py-3 text-sm font-semibold text-white shadow-lg transition hover:scale-105 hover:bg-[#1d6347]">Support the Mission</a>
              <a href="#progress" className="rounded-lg border border-white/60 bg-white/10 px-6 py-3 text-sm font-semibold text-white backdrop-blur transition hover:scale-105 hover:bg-white/20">View Fundraising Progress</a>
            </div>
          </Reveal>

          <Reveal variant="fade" delay={1300}>
            <p className="mt-5 text-sm italic text-white/70">Every contribution matters. Every member has a part to play. Together, we can make a lasting difference.</p>
          </Reveal>
        </div>

        <Reveal variant="zoom-in" delay={700}>
          <div className="rounded-2xl border border-[#7fb9a0]/50 bg-[#247a58] p-5 text-white shadow-2xl">
            {!data && !failed && (
              <div className="animate-pulse space-y-3">
                <div className="h-4 w-28 rounded bg-white/25" />
                <div className="h-8 w-44 rounded bg-white/25" />
                <div className="h-5 w-full rounded-full bg-white/25" />
              </div>
            )}
            {failed && !data && <p className="text-center text-sm text-white/80">Figures are temporarily unavailable.</p>}
            {data && (
              <>
                <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-[#f0d08a]">Live tally</p>
                <div className="mb-3 flex items-end justify-between gap-3">
                  <div>
                    <p className="text-xs uppercase tracking-wide text-white/75">Raised so far</p>
                    <p className="text-2xl font-bold text-white sm:text-3xl"><CountUp value={data.collected} format={(n) => formatKsh(n)} /></p>
                  </div>
                  <div className="text-right">
                    <p className="text-3xl font-bold text-[#f0d08a]"><CountUp value={data.percent} format={(n) => `${Math.round(n * 10) / 10}%`} /></p>
                    <p className="text-xs text-white/75">of {formatKsh(data.target)}</p>
                  </div>
                </div>
                <GlowProgressBar percent={data.percent} milestonePercent={data.milestone.percent} onDark />
              </>
            )}
          </div>
        </Reveal>
      </div>

      <a href="#progress" aria-label="Scroll to progress" className="absolute bottom-4 left-1/2 -translate-x-1/2 animate-bounce text-white/80 hover:text-white">
        <ChevronDown size={28} />
      </a>
    </section>
  )
}