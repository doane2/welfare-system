'use client'
import { useEffect, useState, type ComponentType } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  BadgeCheck, ChevronsLeft, ChevronsRight, FileText, HeartHandshake, KeyRound, Layers, LayoutDashboard,
  LogOut, Megaphone, MessageSquare, Receipt, ScrollText, ShieldCheck, Upload, Users,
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

export default function AdminShell({ children }: { children: React.ReactNode }) {
  const path = usePathname()
  const { user, signOut } = useAuth()
  const [collapsed, setCollapsed] = useState(false)

  useEffect(() => {
    try { setCollapsed(localStorage.getItem(KEY) === '1') } catch { /* storage unavailable */ }
  }, [])

  const toggle = () => {
    const next = !collapsed
    setCollapsed(next)
    try { localStorage.setItem(KEY, next ? '1' : '0') } catch { /* storage unavailable */ }
  }

  return (
    <div className="min-h-screen bg-[#f5f6f8] md:flex">
      <aside
        className={`flex flex-col border-b border-gray-200 bg-white md:sticky md:top-0 md:h-screen md:shrink-0 md:self-start md:border-b-0 md:border-r md:transition-[width] md:duration-300 ${collapsed ? 'md:w-[76px]' : 'md:w-64'}`}
      >
        <div className={`shrink-0 border-b border-gray-100 p-4 ${collapsed ? 'md:px-2' : ''}`}>
          <div className={`flex items-start ${collapsed ? 'md:flex-col md:items-center md:gap-3' : 'justify-between gap-2'}`}>
            {collapsed && (
              <span
                aria-hidden
                className="hidden h-9 w-9 place-items-center rounded-xl text-sm font-extrabold text-white md:grid"
                style={{ background: 'linear-gradient(135deg,#d9a441,#247a58)' }}
              >C</span>
            )}
            <div className={`min-w-0 ${collapsed ? 'md:hidden' : ''}`}>
              <div className="mb-2 h-1 w-10 rounded-full bg-[#d9a441]" />
              <p className="truncate text-sm font-bold text-[#247a58]">Crater LED Display Mission</p>
              <p className="text-[11px] text-gray-500">Treasurer console</p>
            </div>
            <button
              type="button"
              onClick={toggle}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden shrink-0 rounded-lg border border-gray-200 p-1.5 text-gray-500 transition hover:bg-gray-50 hover:text-gray-800 md:inline-flex"
            >
              {collapsed ? <ChevronsRight size={16} /> : <ChevronsLeft size={16} />}
            </button>
          </div>
        </div>

        <nav className="tally-scroll flex gap-1 overflow-x-auto p-3 md:min-h-0 md:flex-1 md:flex-col md:overflow-x-hidden md:overflow-y-auto">
          {NAV.filter((n) => !n.primaryOnly || user?.isPrimary).map((n) => {
            const active = n.href === '/admin' ? path === '/admin' : path.startsWith(n.href)
            return (
              <Link
                key={n.href}
                href={n.href}
                title={collapsed ? n.label : undefined}
                aria-label={n.label}
                className={`flex shrink-0 items-center gap-3 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition ${collapsed ? 'md:justify-center md:px-0' : ''} ${active ? 'bg-emerald-50 text-[#247a58] md:shadow-[inset_3px_0_0_#d9a441]' : 'text-gray-700 hover:bg-gray-50'}`}
              >
                <n.Icon className="hidden h-[18px] w-[18px] shrink-0 md:block" />
                <span className={collapsed ? 'md:sr-only' : ''}>{n.label}</span>
              </Link>
            )
          })}
        </nav>

        <div className={`hidden shrink-0 border-t border-gray-100 md:block ${collapsed ? 'p-2' : 'p-4'}`}>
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

      {/* min-w-0 + overflow-x-clip: wide tables and slide-in animations can never stretch the page sideways */}
      <div className="min-w-0 flex-1 overflow-x-clip">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-gray-200 bg-white px-4 py-3 md:hidden">
          <span className="truncate text-sm font-semibold text-gray-800">{user?.fullName}</span>
          <div className="flex gap-3">
            <Link href="/admin/change-password" className="text-xs font-semibold text-gray-600 underline">Password</Link>
            <button onClick={signOut} className="text-xs font-semibold text-gray-600 underline">Sign out</button>
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl p-4 md:p-8">{children}</main>
      </div>
    </div>
  )
}
