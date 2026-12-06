'use client'
import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { useAuth } from '../../../lib/tallyAuth'
import { getReports, generateReport, downloadReportPdf, errMsg } from '../../../lib/tallyApi'
import { saveBlob } from '../../../lib/download'
import { formatKsh, formatDate, formatDateTime } from '../../../lib/format'
import { Card, Badge, btnPrimary, btnGhost, inputCls, labelCls } from '../../../components/tally/ui'

export default function ReportsPage() {
  const { user } = useAuth()
  const [reports, setReports] = useState<any[]>([])
  const [date, setDate] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [dl, setDl] = useState('')
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      const { data } = await getReports()
      setReports(data.items)
      setDate((d) => d || data.suggestedWeekEnding)
    } catch (e) { toast.error(errMsg(e)) } finally { setLoading(false) }
  }, [])
  useEffect(() => { load() }, [load])

  const run = async (weekEnding: string, regenerate = false) => {
    setBusy(true)
    try {
      const { data } = await generateReport({ weekEnding, committeeMessage: message, regenerate })
      toast.success(data.message)
      setMessage('')
      await load()
    } catch (e: any) { toast.error(errMsg(e)) } finally { setBusy(false) }
  }

  const download = async (r: any, audience: 'admin' | 'public') => {
    const key = r.id + audience
    setDl(key)
    try {
      const res = await downloadReportPdf(r.id, audience)
      saveBlob(res.data, `crater-led-report-${r.weekEnding}${audience === 'public' ? '-public' : ''}.pdf`)
    } catch { toast.error('Could not download the PDF. Please try again.') } finally { setDl('') }
  }

  const regenerate = (r: any) => {
    if (!window.confirm(`Regenerate the report for the week ending ${formatDate(r.weekEnding)}? The saved snapshot will be replaced with today's figures.`)) return
    run(r.weekEnding, true)
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Weekly reports</h1>
        <p className="text-sm text-gray-500">Each report is a saved snapshot of one week (Monday to Sunday, Nairobi time), so past reports never change when data is corrected later.</p>
      </div>

      <Card title="Generate a report">
        <div className="grid gap-4 md:grid-cols-[220px_1fr]">
          <div>
            <label className={labelCls}>Any date in the week</label>
            <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} />
            <p className="mt-1 text-[11px] text-gray-500">The report covers Monday to Sunday of that week.</p>
          </div>
          <div>
            <label className={labelCls}>Message from the fundraising committee (optional)</label>
            <textarea className={inputCls} rows={3} maxLength={1500} value={message} onChange={(e) => setMessage(e.target.value)}
              placeholder="Left blank, the report uses the published weekly update for that week if there is one." />
          </div>
        </div>
        <div className="mt-4">
          <button className={`${btnPrimary} w-full sm:w-auto`} disabled={busy || !date} onClick={() => run(date)}>{busy ? 'Working...' : 'Generate report'}</button>
        </div>
      </Card>

      <Card title="Saved reports">
        {loading ? <p className="text-sm text-gray-500">Loading...</p> : !reports.length ? (
          <p className="text-sm text-gray-500">No reports yet. Generate the first one above.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="tally-rt w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-gray-200 text-xs uppercase tracking-wide text-gray-500">
                  <th className="py-2 pr-3">Week ending</th><th className="py-2 pr-3">Total to date</th><th className="py-2 pr-3">New this week</th>
                  <th className="py-2 pr-3">Generated</th><th className="py-2 text-right">PDF</th>
                </tr>
              </thead>
              <tbody>
                {reports.map((r) => (
                  <tr key={r.id} className="border-b border-gray-100 align-middle">
                    <td className="py-3 pr-3 font-semibold text-gray-900">{formatDate(r.weekEnding)}</td>
                    <td className="py-3 pr-3">{formatKsh(r.collected)} <span className="text-xs text-gray-500">({r.percent}%)</span></td>
                    <td className="py-3 pr-3">{formatKsh(r.newTotal)} <span className="text-xs text-gray-500">({r.newCount})</span></td>
                    <td className="py-3 pr-3 text-xs text-gray-500">{formatDateTime(r.createdAt)} {r.hasMessage && <Badge tone="gold">Message</Badge>}</td>
                    <td className="py-3">
                      <div className="flex flex-wrap justify-end gap-2">
                        <button className={btnGhost} disabled={dl === r.id + 'admin'} onClick={() => download(r, 'admin')}>{dl === r.id + 'admin' ? '...' : 'Admin copy'}</button>
                        <button className={btnGhost} disabled={dl === r.id + 'public'} onClick={() => download(r, 'public')}>{dl === r.id + 'public' ? '...' : 'Public copy'}</button>
                        {user?.isPrimary && <button className={btnGhost} disabled={busy} onClick={() => regenerate(r)}>Regenerate</button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-[11px] text-gray-500">The admin copy lists this week&apos;s contributions with names. The public copy has totals only and is what the website&apos;s &ldquo;View latest fundraising report&rdquo; button shows.</p>
      </Card>
    </div>
  )
}