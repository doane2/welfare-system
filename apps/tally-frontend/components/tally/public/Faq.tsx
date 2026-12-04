'use client'
import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import Section, { Heading } from './Section'
import Reveal from './Reveal'
import { formatKsh } from '../../../lib/format'
import { FALLBACK_TARGET, SECTION_BG, type PublicSummary } from '../../../lib/tallySite'

export default function Faq({ data }: { data: PublicSummary | null }) {
  const [open, setOpen] = useState<number | null>(0)
  const cost = formatKsh(data?.target ?? FALLBACK_TARGET)

  const items = [
    { q: 'What is the LED Display Mission?', a: 'It is a church fundraising initiative to acquire and install two P2.5 Indoor LED Display Screens at SDA Church Crater.' },
    { q: 'What is the total project cost?', a: `The total project cost is ${cost}, inclusive of installation.` },
    { q: 'Can I contribute any amount?', a: 'Yes. Every contribution is welcome, regardless of the amount.' },
    { q: 'Can I contribute as a family or group?', a: 'Yes. Families, departments, friends and other groups are encouraged to participate.' },
    { q: 'Can I make a pledge?', a: 'Yes. Pledges can be submitted to the fundraising committee. They are tracked separately from actual collections.' },
    { q: 'How will contributions be accounted for?', a: 'All contributions are verified and recorded by authorised church financial administrators. Aggregate fundraising progress is shared publicly.' },
    { q: 'How can I confirm my contribution?', a: 'Retain your M-Pesa transaction confirmation and contact the authorised fundraising team if you need assistance.' },
  ]

  return (
    <Section id="faq" bg={SECTION_BG.faq}>
      <Heading eyebrow="FAQ" title="Frequently asked questions" />
      <div className="mx-auto max-w-3xl space-y-3">
        {items.map((it, i) => {
          const isOpen = open === i
          return (
            <Reveal key={it.q} variant="up" delay={i * 60}>
              <div className={`rounded-2xl border bg-white shadow-sm transition ${isOpen ? 'border-[#d9a441]' : 'border-gray-200'}`}>
                <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : i)} className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left">
                  <span className="text-sm font-semibold text-gray-900 sm:text-base">{it.q}</span>
                  <ChevronDown size={18} className={`shrink-0 text-[#247a58] transition-transform duration-300 ${isOpen ? 'rotate-180' : ''}`} />
                </button>
                <div className={`grid transition-all duration-300 ${isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
                  <div className="overflow-hidden"><p className="px-5 pb-4 text-sm text-gray-600">{it.a}</p></div>
                </div>
              </div>
            </Reveal>
          )
        })}
      </div>
    </Section>
  )
}