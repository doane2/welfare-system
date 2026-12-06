'use client'
import type { ReactNode } from 'react'

export const inputCls = 'w-full min-w-0 rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-base text-gray-900 outline-none sm:text-sm focus:border-[#247a58] focus:ring-2 focus:ring-[#247a58]/20'
export const labelCls = 'mb-1.5 block text-xs font-semibold text-gray-600'
export const btnPrimary = 'rounded-lg bg-[#247a58] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1d6347] disabled:cursor-not-allowed disabled:opacity-60'
export const btnGhost = 'rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 sm:py-1.5 disabled:opacity-60'
export const btnDanger = 'rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 sm:py-1.5 disabled:opacity-60'

const TONES: Record<string, string> = {
  green: 'bg-emerald-50 text-emerald-800',
  gold: 'bg-amber-50 text-amber-800',
  red: 'bg-red-50 text-red-700',
  gray: 'bg-gray-100 text-gray-600',
}
export function Badge({ tone = 'gray', children }: { tone?: 'green' | 'gold' | 'red' | 'gray'; children: ReactNode }) {
  return <span className={`inline-flex max-w-full rounded-full px-2.5 py-0.5 text-[11px] font-semibold sm:whitespace-nowrap ${TONES[tone]}`}>{children}</span>
}

export function Card({ title, children, className = '' }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5 ${className}`}>
      {title && <h2 className="mb-3 text-sm font-semibold text-gray-800">{title}</h2>}
      {children}
    </section>
  )
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onClick={onClose}>
      <div className="tally-fade-zoom max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-xl sm:max-h-[90vh] sm:max-w-md sm:rounded-2xl sm:p-6" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-bold text-gray-900">{title}</h3>
          <button onClick={onClose} aria-label="Close" className="-mr-2 -mt-1 p-2 text-2xl leading-none text-gray-400 hover:text-gray-700">&times;</button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <main className="grid min-h-screen place-items-center bg-white px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-gray-200 bg-[#f5f6f8] p-5 shadow-sm sm:p-8">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 h-1 w-16 rounded-full bg-[#d9a441]" />
          <p className="text-xs font-semibold uppercase tracking-widest text-[#d9a441]">Crater LED Display Mission</p>
          <h1 className="mt-2 text-2xl font-bold text-gray-900">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-gray-500">{subtitle}</p>}
        </div>
        {children}
        <p className="mt-6 text-center text-[11px] text-gray-400">
          Powered by{' '}
          <a href="https://www.doanebrightpathdigital.com" target="_blank" rel="noopener noreferrer" className="underline">Doane Brightpath Digital</a>
        </p>
      </div>
    </main>
  )
}