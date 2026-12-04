'use client'
import { useState } from 'react'
import toast from 'react-hot-toast'
import { Copy, Check, Share2 } from 'lucide-react'
import Section, { Heading } from './Section'
import Reveal from './Reveal'
import SubmitPaymentModal from './SubmitPaymentModal'
import { FALLBACK_PAYBILL, FALLBACK_ACCOUNT, SECTION_BG, type PublicSummary } from '../../../lib/tallySite'

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      document.body.removeChild(ta)
      return ok
    } catch {
      return false
    }
  }
}

function CopyField({ label, value }: { label: string; value: string }) {
  const [done, setDone] = useState(false)
  const onCopy = async () => {
    const ok = await copyText(value)
    if (ok) {
      setDone(true)
      toast.success(`${label} copied`)
      setTimeout(() => setDone(false), 2000)
    } else toast.error('Could not copy. Please type it manually.')
  }
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3">
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{label}</p>
        <p className="truncate text-2xl font-bold tracking-wide text-gray-900">{value}</p>
      </div>
      <button type="button" onClick={onCopy} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#247a58] px-3 py-2 text-xs font-semibold text-[#247a58] transition hover:scale-105 hover:bg-[#247a58] hover:text-white">
        {done ? <Check size={14} /> : <Copy size={14} />}
        {done ? 'Copied' : 'Copy'}
      </button>
    </div>
  )
}

export default function HowToContribute({ data }: { data: PublicSummary | null }) {
  const paybill = data?.paybill || FALLBACK_PAYBILL
  const account = data?.accountReference || FALLBACK_ACCOUNT
  const [claimOpen, setClaimOpen] = useState(false)

  const steps = [
    'Open M-Pesa on your phone.',
    'Select Lipa na M-Pesa.',
    'Select PayBill.',
    `Enter Business Number: ${paybill}.`,
    `Enter Account Number: ${account}.`,
    'Enter your contribution amount.',
    'Confirm your payment.',
  ]
  const waText = `Join me in supporting the Crater SDA Church LED Display Mission. M-Pesa PayBill ${paybill}, Account ${account}.`

  return (
    <Section id="give" tone="soft" bg={SECTION_BG.give}>
      <Heading eyebrow="How to give" title="Your contribution is just a few steps away." intro="Supporting the LED Display Mission is simple. Use the official church M-Pesa PayBill details below." />

      <div className="grid gap-6 lg:grid-cols-2">
        <Reveal variant="left">
          <ol className="h-full space-y-3 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
            {steps.map((s, i) => (
              <li key={i} className="flex gap-3">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#d9a441] text-xs font-bold text-white">{i + 1}</span>
                <span className="pt-0.5 text-sm text-gray-700">{s}</span>
              </li>
            ))}
            <li className="pt-1 text-xs text-gray-500">Please retain your M-Pesa confirmation message for reference and verification.</li>
          </ol>
        </Reveal>

        <Reveal variant="right" delay={120}>
          <div className="h-full rounded-2xl border-2 border-[#d9a441] bg-white p-6 shadow-sm">
            <p className="text-sm font-semibold text-gray-800">Contribute via M-Pesa</p>
            <div className="mt-4 space-y-3">
              <CopyField label="PayBill number" value={paybill} />
              <CopyField label="Account number" value={account} />
            </div>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(waText)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-xs font-semibold text-gray-700 transition hover:scale-105 hover:bg-gray-50"
            >
              <Share2 size={14} /> Share on WhatsApp
            </a>
            <button
              type="button"
              onClick={() => setClaimOpen(true)}
              className="mt-4 inline-flex items-center rounded-lg bg-[#247a58] px-4 py-2 text-xs font-semibold text-white transition hover:scale-105 hover:bg-[#1d6347] sm:ml-3"
            >
              Submit payment details
            </button>
            <p className="mt-4 text-xs text-gray-500">
              Your gift appears on the live tally once our treasury team records it. Always use the account number above so your contribution reaches this mission.
            </p>
          </div>
        </Reveal>
      </div>
    {claimOpen && <SubmitPaymentModal onClose={() => setClaimOpen(false)} />}
    </Section>
  )
}