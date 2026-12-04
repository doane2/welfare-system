import Link from 'next/link'

export const metadata = { title: 'Privacy notice | Crater LED Display Mission' }

const H = ({ children }: { children: React.ReactNode }) => (
  <h2 className="mt-8 text-lg font-bold text-gray-900">{children}</h2>
)

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 text-sm leading-relaxed text-gray-700">
      <Link href="/" className="text-[#247a58] underline">&larr; Back to the mission</Link>
      <div className="mt-6 h-1 w-14 rounded-full bg-[#d9a441]" />
      <h1 className="mt-3 text-3xl font-bold text-gray-900">Privacy notice</h1>
      <p className="mt-1 text-xs text-gray-500">Crater LED Display Mission &middot; SDA Church Crater, Nakuru &middot; Last updated December 2026</p>

      <H>Who we are</H>
      <p>The Crater LED Display Mission is a church fundraising initiative of SDA Church Crater, Nakuru, Kenya. The church fundraising team is responsible for the personal information described below.</p>

      <H>What we collect</H>
      <p><strong>Public figures.</strong> This website shows only totals: amount raised, percentage, department and portion progress. It never shows names, phone numbers or M-Pesa codes.</p>
      <p className="mt-2"><strong>Payment details form.</strong> If you choose to submit payment details we receive your M-Pesa transaction code, the amount, and optionally your name, phone or email and a category.</p>
      <p className="mt-2"><strong>Contact form.</strong> We receive your name, your email and/or phone number, a subject and your message.</p>
      <p className="mt-2"><strong>M-Pesa statements.</strong> Authorised finance administrators record contributions from the church M-Pesa statement, which can include the payer name and phone number shown by M-Pesa.</p>

      <H>Why we use it</H>
      <p>To verify and record contributions accurately, to keep the church accounts and an audit trail, to reply to your questions, and to report overall progress to the congregation. We do not sell your information and we do not use it for marketing.</p>

      <H>Who can see it</H>
      <p>Only authorised church finance administrators can see individual contribution records, payment details submissions and messages. Our hosting, database and email providers process data on our behalf to run the website.</p>

      <H>How long we keep it</H>
      <p>Contribution records are kept for as long as the church needs them for its accounts and audit trail. Contact messages and unmatched payment submissions are kept only as long as needed to respond and verify.</p>

      <H>Your rights</H>
      <p>Under the Data Protection Act, 2019 (Kenya) you may ask to see the personal information we hold about you, ask us to correct it, or object to how it is used. Some contribution records must be kept for accounting purposes, but we will tell you what we can and cannot change.</p>

      <H>Contact us</H>
      <p>Use the contact form on the <Link href="/#contact" className="text-[#247a58] underline">home page</Link>, or speak to any member of the church fundraising team.</p>
    </main>
  )
}
