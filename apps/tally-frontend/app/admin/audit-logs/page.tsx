'use client'
import { useEffect, useState } from 'react'
import { getAuditLogs, errMsg } from '../../../lib/tallyApi'
import { Card, btnGhost } from '../../../components/tally/ui'

export default function AuditLogsPage() {
  const [data, setData] = useState<any>({ items: [], page: 1, pages: 1, total: 0 })
  const [page, setPage] = useState(1)
  const [error, setError] = useState('')

  useEffect(() => {
    getAuditLogs({ page, limit: 25 }).then((r) => { setData(r.data); setError('') }).catch((e) => setError(errMsg(e)))
  }, [page])

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Audit log</h1>
        <p className="text-sm text-gray-500">{data.total} recorded actions</p>
      </div>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <Card>
        <div className="overflow-x-auto">
          <table className="tally-rt w-full min-w-[640px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-gray-500">
              <tr><th className="py-2 pr-3">When</th><th className="pr-3">Who</th><th className="pr-3">Action</th><th className="pr-3">IP</th><th>Details</th></tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {data.items.map((l: any) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap py-2.5 pr-3 text-gray-600">{new Date(l.createdAt).toLocaleString('en-KE')}</td>
                  <td className="pr-3 text-gray-800">{l.user?.fullName || '-'}</td>
                  <td className="pr-3"><code className="text-xs">{l.action}</code></td>
                  <td className="whitespace-nowrap pr-3 text-xs text-gray-500">{l.ip || '-'}</td>
                  <td className="text-gray-500">{l.details || ''}</td>
                </tr>
              ))}
              {!data.items.length && <tr><td colSpan={5} className="py-6 text-center text-gray-400">No activity yet</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="mt-4 flex items-center justify-between">
          <button className={btnGhost} disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span className="text-xs text-gray-500">Page {data.page} of {data.pages}</span>
          <button className={btnGhost} disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      </Card>
    </div>
  )
}