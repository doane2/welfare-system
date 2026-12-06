'use client'
import { useEffect, useRef, useState, type ComponentType } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  BadgeCheck, ChevronsLeft, ChevronsRight, FileText, HeartHandshake, KeyRound, Layers, LayoutDashboard,
  LogOut, Megaphone, Menu, MessageSquare, Receipt, ScrollText, ShieldCheck, Upload, Users, X,
} from 'lucide-react'
import { useAuth } from '../../../lib/tallyAuth'

type NavItem = { href: string; label: string; Icon: ComponentType<{ className?: string }>; primaryOnly?: boolean }

const NAV: NavItem[] = [
  { href: '/admin', label: 'Dashboard', Icon: LayoutDashboard },
  { href: '/admin/contributions', label: 'Contributions', Icon: Receipt },
  { href: '/admin/import', label: 'Statement import', Icon: Upload },
  { href: '/admin/pledges', label: 'Pledges', Icon: HeartHandshake },
  { href: '/admin/sponsorship', label: 'Sponsorship', Icon: Layers },
  { href: '/admin/departments', label: 'Departments', Icon: Users },
  { href: '/admin/reports', label: 'Weekly reports', Icon: FileText },
  { href: '/admin/updates', label: 'Weekly updates', Icon: Megaphone },
  { href: '/admin/verification', label: 'Payment claims', Icon: BadgeCheck },
  { href: '/admin/inquiries', label: 'Inquiries', Icon: MessageSquare },
  { href: '/admin/admins', label: 'Administrators', Icon: ShieldCheck, primaryOnly: true },
  { href: '/admin/audit-logs', label: 'Audit log', Icon: ScrollText },
]

const KEY = 'tally_sidebar_collapsed'
const isActive = (path: string, href: string) => (href === '/admin' ? path === '/admin' : path.startsWith(href))
// Column headings that should not be printed as a label when a table turns into cards on phones
const NO_LABEL = /^(actions?|assign|pdf)$/i

function NavList({ items, path, collapsed = false, onNavigate }: { items: NavItem[]; path: string; collapsed?: boolean; onNavigate?: () => void }) {
  return (
    <>
      {items.map((n) => {
        const active = isActive(path, n.href)
        return (
          <Link
            key={n.href}
            href={n.href}
            onClick={onNavigate}
            title={collapsed ? n.label : undefined}
            aria-label={n.label}
            aria-current={active ? 'page' : undefined}
            className={`flex shrink-0 items-center gap-3 whitespace-nowrap rounded-lg py-2.5 text-sm font-medium transition lg:py-2 ${collapsed ? 'justify-center px-0' : 'px-3'} ${active ? 'bg-emerald-50 text-[#247a58] shadow-[inset_3px_0_0_#d9a441]' : 'text-gray-700 hover:bg-gray-50'}`}
          >
            <n.Icon className="h-[18px] w-[18px] shrink-0" />
            <span className={collapsed ? 'sr-only' : ''}>{n.label}</span>
          </Link>
        )
      })}
    </>
  )
}

export default function AdminShell({ children }: { children: React.ReactNode }) {
  const path = usePathname()
  const { user, signOut } = useAuth()
  const [collapsed, setCollapsed] = useState(false)
  const [open, setOpen] = useState(false)
  const mainRef = useRef<HTMLElement>(null)

  const items = NAV.filter((n) => !n.primaryOnly || user?.isPrimary)
  const current = items.find((n) => isActive(path, n.href))?.label ?? (path.startsWith('/admin/change-password') ? 'Change password' : 'Admin')
  const initial = (user?.fullName || 'A').trim().charAt(0).toUpperCase()

  useEffect(() => {
    try { setCollapsed(localStorage.getItem(KEY) === '1') } catch { /* storage unavailable */ }
  }, [])

  const toggle = () => {
    const next = !collapsed
    setCollapsed(next)
    try { localStorage.setItem(KEY, next ? '1' : '0') } catch { /* storage unavailable */ }
  }

  // Close the drawer after every navigation
  useEffect(() => { setOpen(false) }, [path])

  // While the drawer is open: lock page scroll and let Escape close it
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey) }
  }, [open])

  // Rotating a tablet / resizing to desktop width closes the drawer
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    const onChange = () => { if (mq.matches) setOpen(false) }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  // Phone card view for <table class="tally-rt">: copy each column heading onto its cells as data-label
  useEffect(() => {
    const el = mainRef.current
    if (!el) return
    const label = () => {
      el.querySelectorAll<HTMLTableElement>('table.tally-rt').forEach((table) => {
        const heads = Array.from(table.querySelectorAll('thead th')).map((h) => (h.textContent || '').trim())
        table.querySelectorAll('tbody tr').forEach((row) => {
          const cells = Array.from(row.children)
          if (!heads.length || cells.length !== heads.length) return
          cells.forEach((cell, i) => {
            const text = NO_LABEL.test(heads[i]) ? '' : heads[i]
            if (cell.getAttribute('data-label') !== text) cell.setAttribute('data-label', text)
          })
        })
      })
    }
    label()
    const observer = new MutationObserver(label)
    observer.observe(el, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [])

  return (
    <div className="min-h-screen bg-[#f5f6f8] lg:flex">
      {/* Desktop sidebar (1024px and up) */}
      <aside
        className={`sticky top-0 hidden h-screen shrink-0 flex-col self-start border-r border-gray-200 bg-white transition-[width] duration-300 lg:flex ${collapsed ? 'w-[76px]' : 'w-64'}`}
      >
        <div className={`shrink-0 border-b border-gray-100 ${collapsed ? 'px-2 py-4' : 'p-4'}`}>
          <div className={`flex items-start ${collapsed ? 'flex-col items-center gap-3' : 'justify-between gap-2'}`}>
            {collapsed && (
              <span
                aria-hidden
                className="grid h-9 w-9 place-items-center rounded-xl text-sm font-extrabold text-white"
                style={{ background: 'linear-gradient(135deg,#d9a441,#247a58)' }}
              >C</span>
            )}
            <div className={`min-w-0 ${collapsed ? 'hidden' : ''}`}>
              <div className="mb-2 h-1 w-10 rounded-full bg-[#d9a441]" />
              <p className="truncate text-sm font-bold text-[#247a58]">Crater LED Display Mission</p>
              <p className="text-[11px] text-gray-500">Treasurer console</p>
            </div>
            <button
              type="button"
              onClick={toggle}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="inline-flex shrink-0 rounded-lg border border-gray-200 p-1.5 text-gray-500 transition hover:bg-gray-50 hover:text-gray-800"
            >
              {collapsed ? <ChevronsRight size={16} /> : <ChevronsLeft size={16} />}
            </button>
          </div>
        </div>

        <nav className="tally-scroll flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto overflow-x-hidden p-3">
          <NavList items={items} path={path} collapsed={collapsed} />
        </nav>

        <div className={`shrink-0 border-t border-gray-100 ${collapsed ? 'p-2' : 'p-4'}`}>
          {collapsed ? (
            <div className="flex flex-col items-center gap-2">
              <Link href="/admin/change-password" title="Change password" aria-label="Change password" className="rounded-lg border border-gray-200 p-2 text-gray-600 hover:bg-gray-50">
                <KeyRound size={16} />
              </Link>
              <button type="button" onClick={signOut} title="Sign out" aria-label="Sign out" className="rounded-lg border border-gray-200 p-2 text-gray-600 hover:bg-gray-50">
                <LogOut size={16} />
              </button>
            </div>
          ) : (
            <>
              <p className="truncate text-sm font-semibold text-gray-800">{user?.fullName}</p>
              <p className="text-[11px] text-gray-500">{user?.label}</p>
              <div className="mt-3 flex gap-2">
                <Link href="/admin/change-password" className="rounded-lg border border-gray-300 px-2.5 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-50">Password</Link>
                <button onClick={signOut} className="rounded-lg border border-gray-300 px-2.5 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-50">Sign out</button>
              </div>
              <p className="mt-4 text-[10px] text-gray-400">
                Powered by{' '}
                <a href="https://www.doanebrightpathdigital.com" target="_blank" rel="noopener noreferrer" className="underline">Doane Brightpath Digital</a>
              </p>
            </>
          )}
        </div>
      </aside>

      {/* Mobile / tablet drawer (below 1024px) */}
      <div
        className={`fixed inset-0 z-50 transition-[visibility] lg:hidden ${open ? 'visible' : 'invisible delay-300'}`}
        aria-hidden={!open}
      >
        <div
          onClick={() => setOpen(false)}
          className={`absolute inset-0 bg-black/40 transition-opacity duration-300 ${open ? 'opacity-100' : 'opacity-0'}`}
        />
        <aside
          role="dialog"
          aria-modal="true"
          aria-label="Admin navigation"
          className={`absolute inset-y-0 left-0 flex w-[82%] max-w-xs flex-col bg-white shadow-xl transition-transform duration-300 ${open ? 'translate-x-0' : '-translate-x-full'}`}
        >
          <div className="flex shrink-0 items-start justify-between gap-2 border-b border-gray-100 p-4 pt-[max(1rem,env(safe-area-inset-top))]">
            <div className="min-w-0">
              <div className="mb-2 h-1 w-10 rounded-full bg-[#d9a441]" />
              <p className="truncate text-sm font-bold text-[#247a58]">Crater LED Display Mission</p>
              <p className="text-[11px] text-gray-500">Treasurer console</p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close menu"
              className="-mr-1 shrink-0 rounded-lg border border-gray-200 p-2 text-gray-500 hover:bg-gray-50"
            >
              <X size={18} />
            </button>
          </div>

          <nav className="tally-scroll flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-3">
            <NavList items={items} path={path} onNavigate={() => setOpen(false)} />
          </nav>

          <div className="shrink-0 border-t border-gray-100 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <p className="truncate text-sm font-semibold text-gray-800">{user?.fullName}</p>
            <p className="text-[11px] text-gray-500">{user?.label}</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Link
                href="/admin/change-password"
                onClick={() => setOpen(false)}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-gray-300 px-3 py-2.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
              >
                <KeyRound size={14} /> Password
              </Link>
              <button
                type="button"
                onClick={signOut}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-gray-300 px-3 py-2.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
              >
                <LogOut size={14} /> Sign out
              </button>
            </div>
            <p className="mt-4 text-[10px] text-gray-400">
              Powered by{' '}
              <a href="https://www.doanebrightpathdigital.com" target="_blank" rel="noopener noreferrer" className="underline">Doane Brightpath Digital</a>
            </p>
          </div>
        </aside>
      </div>

      {/* min-w-0 + overflow-x-clip: wide tables and slide-in animations can never stretch the page sideways */}
      <div className="min-w-0 flex-1 overflow-x-clip">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-gray-200 bg-white px-3 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] lg:hidden">
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="Open menu"
            aria-expanded={open}
            className="-ml-1 shrink-0 rounded-lg p-2 text-gray-700 hover:bg-gray-100"
          >
            <Menu size={22} />
          </button>
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-[#247a58]">Crater LED Mission</p>
            <p className="truncate text-sm font-bold text-gray-900">{current}</p>
          </div>
          <span
            aria-hidden
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-bold text-white"
            style={{ background: 'linear-gradient(135deg,#d9a441,#247a58)' }}
          >{initial}</span>
        </header>
        <main ref={mainRef} className="mx-auto w-full max-w-6xl p-3 sm:p-4 lg:p-8">{children}</main>
      </div>
    </div>
  )
}
