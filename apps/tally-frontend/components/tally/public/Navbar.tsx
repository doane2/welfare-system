'use client'
import { useEffect, useState } from 'react'
import { Menu, X } from 'lucide-react'
import { LOGO_SRC } from '../../../lib/tallySite'

const LINKS = [
  { id: 'home', label: 'Home' },
  { id: 'progress', label: 'Progress' },
  { id: 'mission', label: 'The Mission' },
  { id: 'sponsorship', label: 'Sponsorship' },
  { id: 'give', label: 'How to Give' },
  { id: 'contact', label: 'Contact' },
]

export default function Navbar() {
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const [active, setActive] = useState('home')

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return
    const els = LINKS.map((l) => document.getElementById(l.id)).filter(Boolean) as HTMLElement[]
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) setActive(e.target.id) })
    }, { rootMargin: '-35% 0px -60% 0px' })
    els.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [])

  return (
    <header className={`sticky top-0 z-40 border-b bg-white/90 backdrop-blur transition-shadow ${scrolled ? 'border-gray-200 shadow-sm' : 'border-transparent'}`}>
      <div className="mx-auto grid h-16 max-w-6xl grid-cols-[1fr_auto] items-center gap-3 px-4 lg:grid-cols-[1fr_auto_1fr]">
        <a href="#home" className="flex min-w-0 items-center gap-3" onClick={() => setOpen(false)}>
          <img src={LOGO_SRC} alt="Crater SDA Church logo" className="h-10 w-auto shrink-0 object-contain sm:h-11" />
          <span className="flex min-w-0 flex-col border-l-2 border-[#d9a441] pl-3 leading-tight">
            <span className="truncate text-[15px] font-bold text-gray-900 sm:text-base">Crater SDA Church</span>
            <span className="truncate text-xs font-medium text-[#247a58]">Nakuru, Kenya</span>
          </span>
        </a>

        <nav className="hidden items-center justify-center gap-1 lg:flex">
          {LINKS.map((l) => (
            <a key={l.id} href={`#${l.id}`} className={`rounded-lg px-3 py-2 text-sm font-medium transition ${active === l.id ? 'bg-[#f5f6f8] text-[#247a58]' : 'text-gray-600 hover:bg-[#f5f6f8] hover:text-gray-900'}`}>{l.label}</a>
          ))}
        </nav>

        <div className="flex items-center justify-end gap-2">
          <a href="#give" className="hidden rounded-lg bg-[#247a58] px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:scale-105 hover:bg-[#1d6347] lg:inline-block">Support the Mission</a>
          <button
            type="button"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="rounded-lg border border-gray-200 p-2 text-gray-700 hover:bg-gray-50 lg:hidden"
          >
            {open ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {open && (
        <nav className="tally-fade-zoom border-t border-gray-100 bg-white px-4 pb-4 pt-2 lg:hidden">
          {LINKS.map((l) => (
            <a key={l.id} href={`#${l.id}`} onClick={() => setOpen(false)} className={`block rounded-lg px-3 py-3 text-sm font-medium ${active === l.id ? 'bg-[#f5f6f8] text-[#247a58]' : 'text-gray-700 hover:bg-[#f5f6f8]'}`}>{l.label}</a>
          ))}
          <a href="#give" onClick={() => setOpen(false)} className="mt-2 block rounded-lg bg-[#247a58] px-4 py-3 text-center text-sm font-semibold text-white">Support the Mission</a>
        </nav>
      )}
    </header>
  )
}