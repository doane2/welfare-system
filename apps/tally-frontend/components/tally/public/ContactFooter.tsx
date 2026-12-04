import Section, { Heading } from './Section'
import Reveal from './Reveal'
import ContactForm from './ContactForm'
import { LOGO_SRC, FALLBACK_PAYBILL, FALLBACK_ACCOUNT, SECTION_BG, type PublicSummary } from '../../../lib/tallySite'

const QUICK = [
  { href: '#home', label: 'Home' },
  { href: '#mission', label: 'The Mission' },
  { href: '#progress', label: 'Fundraising Progress' },
  { href: '#give', label: 'How to Give' },
  { href: '#contact', label: 'Contact' },
]

export default function ContactFooter({ data }: { data: PublicSummary | null }) {
  return (
    <>
      <Section id="contact" tone="soft" bg={SECTION_BG.contact}>
        <Heading
          eyebrow="Contact"
          title="Have questions? We are here to help."
          intro="Would you like more information about the LED Display Mission, sponsorship opportunities or contribution arrangements? Contact the church fundraising team."
        />
        <Reveal variant="zoom-in">
          <div className="mx-auto max-w-3xl"><ContactForm /></div>
        </Reveal>
      </Section>

      <footer className="border-t-4 border-[#d9a441] bg-white px-4 pb-24 pt-12 lg:pb-10">
        <div className="mx-auto max-w-6xl">
          <div className="grid gap-8 md:grid-cols-3">
            <Reveal variant="up">
              <div>
                <div className="flex items-center gap-3">
                  <img src={LOGO_SRC} alt="" className="h-12 w-auto" />
                  <div className="leading-tight">
                    <p className="font-bold text-gray-900">SDA Church Crater</p>
                    <p className="text-sm text-[#247a58]">Nakuru, Kenya</p>
                  </div>
                </div>
                <p className="mt-3 text-sm font-semibold text-gray-800">One Church. One Mission. Let&apos;s Light Up Crater!</p>
                <p className="mt-3 text-xs text-gray-500">Prefer to talk in person? Please speak to any member of the church fundraising team.</p>
              </div>
            </Reveal>

            <Reveal variant="up" delay={100}>
              <div>
                <p className="text-sm font-bold text-gray-900">Quick links</p>
                <ul className="mt-3 space-y-2">
                  {QUICK.map((q) => (
                    <li key={q.href}><a href={q.href} className="text-sm text-gray-600 transition hover:text-[#247a58]">{q.label}</a></li>
                  ))}
                </ul>
              </div>
            </Reveal>

            <Reveal variant="up" delay={200}>
              <div>
                <p className="text-sm font-bold text-gray-900">Official giving channel</p>
                <div className="mt-3 rounded-xl bg-[#f5f6f8] p-4 text-sm text-gray-700">
                  <p>M-Pesa PayBill: <strong>{data?.paybill || FALLBACK_PAYBILL}</strong></p>
                  <p className="mt-1">Account: <strong>{data?.accountReference || FALLBACK_ACCOUNT}</strong></p>
                </div>
                <p className="mt-4 text-sm italic text-gray-600">&ldquo;Let your light shine before others.&rdquo; &mdash; Matthew 5:16 (NIV)</p>
              </div>
            </Reveal>
          </div>

          <div className="mt-10 border-t border-gray-200 pt-5 text-center text-xs text-gray-500">
            <p>&copy; 2026 SDA Church Crater. All Rights Reserved. <span aria-hidden="true">&middot;</span> <a href="/privacy" className="underline">Privacy notice</a></p>
            <p className="mt-1">
              Website developed and maintained by{' '}
              <a href="https://www.doanebrightpathdigital.com" target="_blank" rel="noopener noreferrer" className="font-semibold text-[#247a58] underline">Doane Brightpath Digital</a>
            </p>
          </div>
        </div>
      </footer>
    </>
  )
}