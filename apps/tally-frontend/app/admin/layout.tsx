'use client'
import { useEffect } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useAuth } from '../../lib/tallyAuth'
import AdminShell from '../../components/tally/admin/AdminShell'

const PUBLIC_PATHS = ['/admin/login', '/admin/accept-invite']

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname()
  const router = useRouter()
  const { user, loading } = useAuth()
  const isPublic = PUBLIC_PATHS.some((p) => path.startsWith(p))

  useEffect(() => {
    if (!loading && !user && !isPublic) router.replace('/admin/login')
  }, [loading, user, isPublic, router])

  if (isPublic) return <>{children}</>
  if (loading || !user) return <div className="grid min-h-screen place-items-center text-sm text-gray-500">Loading...</div>
  return <AdminShell>{children}</AdminShell>
}