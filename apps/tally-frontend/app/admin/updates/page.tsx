'use client'
import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { getUpdates, createUpdate, updateUpdate, deleteUpdate, errMsg } from '../../../lib/tallyApi'
import { formatDate } from '../../../lib/format'
import { Card, Badge, btnPrimary, btnGhost, btnDanger, inputCls, labelCls } from '../../../components/tally/ui'

const blank = { id: '', weekEnding: '', title: '', message: '', milestone: '', isPublished: true }

export default function UpdatesPage() {
  const [items, setItems] = useState<any[]>([])
  const [form, setForm] = useState<any>(blank)
  const [suggested, setSuggested] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      const { data } = await getUpdates()
      setItems(data.items); setSuggested(data.suggestedWeekEnding)
      setForm((f: any) => (f.weekEnding ? f : { ...f, weekEnding: data.suggestedWeekEnding }))
    } catch (e) { toast.error(errMsg(e)) } finally { setLoading(false) }
  }, [])
  useEffect(() => { load() }, [load])

  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }))
  const reset = () => setForm({ ...blank, weekEnding: suggested })

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true)
    try {
      const body = { weekEnding: form.weekEnding, title: form.title, message: form.message, milestone: form.milestone, isPublished: form.isPublished }
      const { data } = form.id ? await updateUpdate(form.id, body) : await createUpdate(body)
      toast.success(data.message); reset(); await load()
    } catch (err) { toast.error(errMsg(err)) } finally { setBusy(false) }
  }

  const edit = (u: any) => {
    setForm({ id: u.id, weekEnding: u.weekEnding, title: u.title, message: u.message, milestone: u.milestone || '', isPublished: u.isPublished })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const toggle = async (u: any) => {
    try { const { data } = await updateUpdate(u.id, { isPublished: !u.isPublished }); toast.success(u.isPublished ? 'Moved back to draft.' : 'Published.'); await load(); void data }
    catch (err) { toast.error(errMsg(err)) }
  }
  const remove = async (u: any) => {
    if (!window.confirm(`Delete "${u.title}"? This cannot be undone.`)) return
    try { await deleteUpdate(u.id); toast.success('Update deleted.'); if (form.id === u.id) reset(); await load() }
    catch (err) { toast.error(errMsg(err)) }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Weekly updates</h1>
        <p className="text-sm text-gray-500">Short messages from the fundraising committee. Published updates appear in &ldquo;Our journey, one week at a time&rdquo; on the public page, with that week&apos;s verified figures added automatically.</p>
      </div>

      <Card title={form.id ? 'Edit update' : 'New update'}>
        <form onSubmit={save} className="space-y-4">
          <div className="grid gap-4 md:grid-cols-[220px_1fr]">
            <div>
              <label className={labelCls}>Any date in the week *</label>
              <input type="date" className={inputCls} value={form.weekEnding} onChange={(e) => set('weekEnding', e.target.value)} />
              <p className="mt-1 text-[11px] text-gray-500">Shown as the Sunday that ends that week.</p>
            </div>
            <div>
              <label className={labelCls}>Title *</label>
              <input className={inputCls} maxLength={120} value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. Week 3: we have passed 35%" />
            </div>
          </div>
          <div>
            <label className={labelCls}>Message *</label>
            <textarea className={inputCls} rows={4} maxLength={1500} value={form.message} onChange={(e) => set('message', e.target.value)}
              placeholder="Together, we are making progress towards acquiring our two LED Display Screens. Thank you to every member, family, department and well-wisher..." />
          </div>
          <div>
            <label className={labelCls}>Milestone achieved (optional)</label>
            <input className={inputCls} maxLength={200} value={form.milestone} onChange={(e) => set('milestone', e.target.value)} placeholder="e.g. 35% milestone reached" />
          </div>
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={form.isPublished} onChange={(e) => set('isPublished', e.target.checked)} /> Publish on the public page
          </label>
          <div className="flex gap-2">
            <button className={btnPrimary} disabled={busy || !form.weekEnding || form.title.trim().length < 3 || form.message.trim().length < 10}>
              {busy ? 'Saving...' : form.id ? 'Save changes' : form.isPublished ? 'Publish update' : 'Save draft'}
            </button>
            {form.id && <button type="button" className={btnGhost} onClick={reset}>Cancel edit</button>}
          </div>
        </form>
      </Card>

      <Card title="All updates">
        {loading ? <p className="text-sm text-gray-500">Loading...</p> : !items.length ? <p className="text-sm text-gray-500">No updates yet.</p> : (
          <ul className="divide-y divide-gray-100">
            {items.map((u) => (
              <li key={u.id} className="flex flex-col gap-3 py-4 md:flex-row md:items-start md:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-gray-900">{u.title}</span>
                    <Badge tone={u.isPublished ? 'green' : 'gray'}>{u.isPublished ? 'Published' : 'Draft'}</Badge>
                    {u.milestone && <Badge tone="gold">{u.milestone}</Badge>}
                  </div>
                  <p className="mt-0.5 text-xs text-gray-500">Week ending {formatDate(u.weekEnding)}</p>
                  <p className="mt-2 line-clamp-3 whitespace-pre-line text-sm text-gray-600">{u.message}</p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <button className={btnGhost} onClick={() => edit(u)}>Edit</button>
                  <button className={btnGhost} onClick={() => toggle(u)}>{u.isPublished ? 'Unpublish' : 'Publish'}</button>
                  <button className={btnDanger} onClick={() => remove(u)}>Delete</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}