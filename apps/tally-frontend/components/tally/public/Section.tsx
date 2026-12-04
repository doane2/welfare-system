'use client'
import type { ReactNode } from 'react'
import Reveal from './Reveal'

const TONES = { white: 'bg-white', soft: 'bg-[#f5f6f8]', dark: 'bg-[#0f2a1f] text-white' }

// Standard section shell with an optional faint background photo (hidden automatically if the file does not exist).
export default function Section({ id, tone = 'white', bg, children }: { id: string; tone?: 'white' | 'soft' | 'dark'; bg?: string; children: ReactNode }) {
  return (
    <section id={id} className={`relative scroll-mt-16 overflow-hidden ${TONES[tone]}`}>
      {bg && (
        <img
          src={bg}
          alt=""
          aria-hidden
          onError={(e) => { e.currentTarget.style.display = 'none' }}
          className={`absolute inset-0 h-full w-full object-cover ${tone === 'dark' ? 'opacity-25' : 'opacity-[0.12]'}`}
        />
      )}
      <div className="relative z-10 mx-auto max-w-6xl px-4 py-14 sm:py-20">{children}</div>
    </section>
  )
}

export function Heading({ eyebrow, title, intro, dark = false }: { eyebrow: string; title: string; intro?: string; dark?: boolean }) {
  return (
    <div className="mx-auto mb-10 max-w-3xl text-center">
      <Reveal variant="down"><p className="text-xs font-semibold uppercase tracking-widest text-[#d9a441]">{eyebrow}</p></Reveal>
      <Reveal variant="up" delay={80}><h2 className={`mt-2 text-3xl font-bold sm:text-4xl ${dark ? 'text-white' : 'text-gray-900'}`}>{title}</h2></Reveal>
      {intro && <Reveal variant="up" delay={160}><p className={`mt-3 text-base ${dark ? 'text-white/80' : 'text-gray-600'}`}>{intro}</p></Reveal>}
    </div>
  )
}