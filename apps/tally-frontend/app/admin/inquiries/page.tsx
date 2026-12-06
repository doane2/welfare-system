'use client'
import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { useAuth } from '../../../lib/tallyAuth'
import { getInquiries, setInquiryStatus, deleteInquiry, errMsg } from '../../../lib/tallyApi'
import { formatDateTime } from '../../../lib/format'
import { Card, Badge, btnGhost, btnDanger, inputCls } from '../../../components/tally/ui'

const TABS = [
  { v: '', label: 'All' }, { v: 'NEW', label: 'New' }, { v: 'READ', label: 'Read' }, { v: 'RESOLVED', label: 'Resolved' },
]
const TONE: Record<string, 'green' | 'gold' | 'gray'> = { NEW: 'gold', READ: 'gray', RESOLVED: 'green' }

export default function InquiriesPage() {
  const { user } = useAuth()
  const [tab, setTab] = useState('')
  const [q, setQ] = useState('')
  const [items, setItems] = useState<any[]>([])
  const [newCount, setNewCount] = useState(0)
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      const { data } = await getInquiries({ status: tab || undefined, q: q || undefined, page })
      setItems(data.items); setNewCount(data.newCount); setPages(data.pages)
    } catch (e) { toast.error(errMsg(e)) } finally { setLoading(false) }
  }, [tab, q, page])
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t) }, [load])

  const mark = async (id: string, status: string) => {
    try { await setInquiryStatus(id, status); await load() } catch (e) { toast.error(errMsg(e)) }
  }
  const remove = async (i: any) => {
    if (!window.confirm(`Delete the message from ${i.fullName}? This cannot be undone.`)) return
    try { await deleteInquiry(i.id); toast.success('Message deleted.'); await load() } catch (e) { toast.error(errMsg(e)) }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Inquiries</h1>
        <p className="text-sm text-gray-500">Messages sent through the contact form on the public page. {newCount > 0 ? `${newCount} new.` : 'No new messages.'}</p>
      </div>

      <Card>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {TABS.map((t) => (
            <button key={t.v} onClick={() => { setTab(t.v); setPage(1) }}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold ${tab === t.v ? 'bg-[#247a58] text-white' : 'bg-[#f5f6f8] text-gray-600 hover:bg-gray-200'}`}>{t.label}</button>
          ))}
          <input className={`${inputCls} sm:ml-auto sm:max-w-xs`} placeholder="Search name, subject, message" value={q} onChange={(e) => { setQ(e.target.value); setPage(1) }} />
        </div>

        {loading ? <p className="text-sm text-gray-500">Loading...</p> : !items.length ? <p className="text-sm text-gray-500">Nothing here.</p> : (
          <ul className="space-y-3">
            {items.map((i) => (
              <li key={i.id} className={`break-words rounded-xl border p-3 sm:p-4 ${i.status === 'NEW' ? 'border-[#d9a441] bg-amber-50/40' : 'border-gray-200 bg-white'}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-gray-900">{i.subject}</p>
                    <p className="text-xs text-gray-500">
                      {i.fullName} &middot; {i.email && <a className="underline" href={`mailto:${i.email}`}>{i.email}</a>}
                      {i.email && i.phone && ' · '}{i.phone && <a className="underline" href={`tel:${i.phone}`}>{i.phone}</a>} &middot; {formatDateTime(i.createdAt)}
                    </p>
                  </div>
                  <Badge tone={TONE[i.status]}>{i.status === 'NEW' ? 'New' : i.status === 'READ' ? 'Read' : 'Resolved'}</Badge>
                </div>
                <p className="mt-3 whitespace-pre-line text-sm text-gray-700">{i.message}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {i.status !== 'READ' && i.status !== 'RESOLVED' && <button className={btnGhost} onClick={() => mark(i.id, 'READ')}>Mark read</button>}
                  {i.status !== 'RESOLVED' && <button className={btnGhost} onClick={() => mark(i.id, 'RESOLVED')}>Mark resolved</button>}
                  {i.status !== 'NEW' && <button className={btnGhost} onClick={() => mark(i.id, 'NEW')}>Mark new</button>}
                  {user?.isPrimary && <button className={btnDanger} onClick={() => remove(i)}>Delete</button>}
                </div>
              </li>
            ))}
          </ul>
        )}

        {pages > 1 && (
          <div className="mt-4 flex items-center justify-end gap-2 text-xs">
            <button className={btnGhost} disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
            <span className="text-gray-500">Page {page} of {pages}</span>
            <button className={btnGhost} disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next</button>
          </div>
        )}
      </Card>
    </div>
  )
}