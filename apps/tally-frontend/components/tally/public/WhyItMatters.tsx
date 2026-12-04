'use client'
import { Sun, Megaphone, BookOpen, Globe, GraduationCap } from 'lucide-react'
import Section, { Heading } from './Section'
import Reveal, { type RevealVariant } from './Reveal'
import { SECTION_BG } from '../../../lib/tallySite'

const CARDS = [
  { icon: Sun, img: '/images/why-worship.jpg', title: 'Enhanced Worship', text: 'Clear visual presentations of hymns, Bible texts and worship materials.' },
  { icon: Megaphone, img: '/images/why-evangelism.jpg', title: 'Effective Evangelism', text: 'Better communication of biblical messages during evangelistic programmes.' },
  { icon: BookOpen, img: '/images/why-discipleship.jpg', title: 'Discipleship and Learning', text: 'Supporting Bible studies, seminars and interactive learning.' },
  { icon: Globe, img: '/images/why-digital.jpg', title: 'Digital Ministry', text: 'Supporting livestream presentations and virtual ministry connections.' },
  { icon: GraduationCap, img: '/images/why-training.jpg', title: 'Mission and Training Centre', text: 'Creating opportunities for digital ministry training, conferences and community programmes.' },
]
const VARIANTS: RevealVariant[] = ['pop', 'up', 'zoom-in', 'up', 'pop']

export default function WhyItMatters() {
  return (
    <Section id="why" tone="soft" bg={SECTION_BG.why}>
      <Heading eyebrow="Why it matters" title="Why these LED displays matter" intro="Five ways this investment strengthens the ministry of our church." />
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-6">
        {CARDS.map((c, i) => {
          const Icon = c.icon
          return (
            <div key={c.title} className={i < 3 ? 'lg:col-span-2' : 'lg:col-span-3'}>
              <Reveal variant={VARIANTS[i]} delay={i * 90} once={false} className="h-full">
                <div className="h-full overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-lg">
                  <div className="relative h-32 overflow-hidden bg-gradient-to-br from-[#247a58] to-[#d9a441]">
                    <img src={c.img} alt="" aria-hidden onError={(e) => { e.currentTarget.style.display = 'none' }} className="absolute inset-0 h-full w-full object-cover" />
                    <div className="absolute inset-0 grid place-items-center bg-black/25 text-white"><Icon size={38} /></div>
                  </div>
                  <div className="p-5">
                    <h3 className="text-lg font-bold text-gray-900">{c.title}</h3>
                    <p className="mt-1.5 text-sm text-gray-600">{c.text}</p>
                  </div>
                </div>
              </Reveal>
            </div>
          )
        })}
      </div>
    </Section>
  )
}