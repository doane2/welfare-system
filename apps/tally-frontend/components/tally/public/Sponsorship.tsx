'use client'
import Section, { Heading } from './Section'
import Reveal, { type RevealVariant } from './Reveal'
import PortionGrid from '../charts/PortionGrid'
import { SECTION_BG, type PublicSummary } from '../../../lib/tallySite'

const OPTIONS: { n: number; title: string; body: string; amount?: string; note?: string; v: RevealVariant; span: string }[] = [
  { n: 1, title: 'Adopt a Section', body: 'Eight sponsorship portions are available. Individuals, families and groups can adopt a portion and help bring the project closer to completion.', amount: 'KSh 119,500', note: 'per sponsorship portion', v: 'left', span: 'lg:col-span-3' },
  { n: 2, title: 'Adopt a Screen', body: 'Two screens. Two opportunities to make a lasting contribution. Families, departments or groups of friends can sponsor one complete screen.', amount: 'KSh 478,000', note: 'per screen', v: 'right', span: 'lg:col-span-3' },
  { n: 3, title: 'The 50-Person Challenge', body: '50 people contributing KSh 20,000 each.', amount: 'KSh 1,000,000', v: 'pop', span: 'lg:col-span-2' },
  { n: 4, title: 'The 100-Person Challenge', body: '100 people contributing KSh 10,000 each.', amount: 'KSh 1,000,000', v: 'pop', span: 'lg:col-span-2' },
  { n: 5, title: 'Individual and Group Giving', body: 'Contribute any amount you are able to give. You can also make a pledge or introduce potential sponsors.', v: 'pop', span: 'lg:col-span-2' },
]

export default function Sponsorship({ data }: { data: PublicSummary | null }) {
  return (
    <Section id="sponsorship" bg={SECTION_BG.sponsorship}>
      <Heading
        eyebrow="Sponsorship opportunities"
        title="There is a place for everyone in this mission."
        intro="Whether you are contributing individually, as a family, a department or a group of friends, there is an opportunity to participate in making this vision a reality."
      />

      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-6">
        {OPTIONS.map((o, i) => (
          <div key={o.n} className={o.span}>
            <Reveal variant={o.v} delay={i * 80} className="h-full">
              <div className="flex h-full flex-col rounded-2xl border border-gray-200 bg-[#f5f6f8] p-6 shadow-sm transition duration-300 hover:-translate-y-1 hover:border-[#d9a441] hover:shadow-lg">
                <span className="text-xs font-semibold uppercase tracking-widest text-[#d9a441]">Option {o.n}</span>
                <h3 className="mt-1 text-xl font-bold text-gray-900">{o.title}</h3>
                <p className="mt-2 flex-1 text-sm text-gray-600">{o.body}</p>
                {o.amount && (
                  <div className="mt-4">
                    <p className="text-2xl font-bold text-[#247a58]">{o.amount}</p>
                    {o.note && <p className="text-xs text-gray-500">{o.note}</p>}
                  </div>
                )}
              </div>
            </Reveal>
          </div>
        ))}
      </div>

      <Reveal variant="up" delay={100}>
        <div className="mt-10 text-center">
          <a href="#give" className="inline-block rounded-lg bg-[#247a58] px-7 py-3 text-sm font-semibold text-white shadow-sm transition hover:scale-105 hover:bg-[#1d6347]">I want to support</a>
        </div>
      </Reveal>

      {data?.portions && data.portions.length > 0 && (
        <Reveal variant="zoom-in" delay={100}>
          <div className="mt-12">
            <div className="mb-4 text-center">
              <h3 className="text-xl font-bold text-gray-900">Live sponsorship portions</h3>
              <p className="mt-1 text-sm text-gray-600">{data.portionsAdopted ?? 0} of {data.portions.length} portions fully adopted. Each tile fills as contributions are allocated.</p>
            </div>
            <PortionGrid portions={data.portions} />
          </div>
        </Reveal>
      )}
    </Section>
  )
}