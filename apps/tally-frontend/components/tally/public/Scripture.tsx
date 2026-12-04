'use client'
import { useEffect, useState } from 'react'
import { Quote } from 'lucide-react'
import Section, { Heading } from './Section'
import Reveal from './Reveal'
import { SECTION_BG } from '../../../lib/tallySite'

const VERSES = [
  { ref: '2 Corinthians 9:7', ver: 'NIV', text: 'God loves a cheerful giver.' },
  { ref: 'Exodus 35:21', ver: 'paraphrased', text: 'Everyone whose heart was moved came and willingly brought an offering for the work of the Lord.' },
  { ref: '1 Chronicles 29:14', ver: 'KJV', text: 'But who am I, and what is my people, that we should be able to offer so willingly after this sort?' },
  { ref: 'Matthew 5:16', ver: 'NIV', text: 'Let your light shine before others.' },
  { ref: 'Proverbs 16:3', ver: 'NIV', text: 'Commit to the LORD whatever you do, and he will establish your plans.' },
  { ref: 'Psalm 127:1', ver: 'KJV', text: 'Except the LORD build the house, they labour in vain that build it.' },
]

export default function Scripture() {
  const [i, setI] = useState(0)
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    if (paused) return
    const t = setInterval(() => setI((x) => (x + 1) % VERSES.length), 7000)
    return () => clearInterval(t)
  }, [paused])

  const v = VERSES[i]
  return (
    <Section id="scripture" bg={SECTION_BG.scripture}>
      <Heading eyebrow="Scripture and inspiration" title="Giving with faith. Serving with purpose." />
      <Reveal variant="zoom-in">
        <div
          className="mx-auto max-w-3xl rounded-2xl border border-gray-200 bg-[#f5f6f8] p-8 text-center shadow-sm sm:p-12"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
        >
          <Quote className="mx-auto text-[#d9a441]" size={36} />
          <div key={i} className="tally-fade-zoom min-h-[150px]">
            <p className="mt-4 text-2xl font-semibold italic leading-snug text-gray-900 sm:text-3xl">{v.text}</p>
            <p className="mt-4 text-sm font-semibold uppercase tracking-widest text-[#247a58]">{v.ref} <span className="font-normal normal-case text-gray-500">({v.ver})</span></p>
          </div>
          <div className="mt-6 flex justify-center gap-2">
            {VERSES.map((_, k) => (
              <button key={k} type="button" aria-label={`Show verse ${k + 1}`} onClick={() => setI(k)} className={`h-2.5 rounded-full transition-all duration-300 ${k === i ? 'w-8 bg-[#d9a441]' : 'w-2.5 bg-gray-300 hover:bg-gray-400'}`} />
            ))}
          </div>
        </div>
      </Reveal>
    </Section>
  )
}