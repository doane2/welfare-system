'use client'
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useAuth } from '../../lib/tallyAuth'
import { errMsg, getDashboardCharts, getOverview } from '../../lib/tallyApi'
import { formatDate, formatDateTime, formatKsh } from '../../lib/format'
import { CATEGORIES, DEPARTMENTS, labelOf } from '../../lib/tallyConstants'
import { Badge, Card, btnGhost, btnPrimary } from '../../components/tally/ui'
import Reveal from '../../components/tally/public/Reveal'
import CountUp from '../../components/tally/public/CountUp'
import KpiCard from '../../components/tally/charts/KpiCard'
import GlowProgressBar from '../../components/tally/charts/GlowProgressBar'
import GlowProgressRing from '../../components/tally/charts/GlowProgressRing'
import CumulativeAreaChart from '../../components/tally/charts/CumulativeAreaChart'
import WeeklyBarChart from '../../components/tally/charts/WeeklyBarChart'
import DepartmentDonut from '../../components/tally/charts/DepartmentDonut'
import DepartmentTargetBars from '../../components/tally/charts/DepartmentTargetBars'
import PledgeVsPaidChart from '../../components/tally/charts/PledgeVsPaidChart'
import PortionGrid from '../../components/tally/charts/PortionGrid'

export default function AdminDashboard() {
  const { user } = useAuth()
  const [ov, setOv] = useState<any>(null)
  const [ch, setCh] = useState<any>(null)
  const [error, setError] = useState('')
  const [chartError, setChartError] = useState('')

  const load = useCallback(async () => {
    const [a, b] = await Promise.allSettled([getOverview(), getDashboardCharts()])
    if (a.status === 'fulfilled') { setOv(a.value.data); setError('') } else setError(errMsg(a.reason))
    if (b.status === 'fulfilled') { setCh(b.value.data); setChartError('') } else setChartError(errMsg(b.reason, 'Charts are temporarily unavailable.'))
  }, [])
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t) }, [load])

  const t = ov?.totals
  const days = t?.milestone?.deadline ? Math.ceil((new Date(t.milestone.deadline).getTime() - Date.now()) / 86400000) : null

  return (
    <div className="space-y-6">
      <Reveal variant="down">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Welcome, {user?.fullName?.split(' ')[0]}</h1>
            <p className="text-sm text-gray-500">Crater LED Display Mission{t ? ` - target ${formatKsh(t.target)}` : ''}</p>
          </div>
          <div className="flex w-full gap-2 sm:w-auto">
            <button className={`${btnGhost} flex-1 sm:flex-none`} onClick={load}>Refresh</button>
            <Link href="/admin/contributions" className={`${btnPrimary} flex-1 text-center sm:flex-none`}>Record contribution</Link>
          </div>
        </div>
      </Reveal>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {!t && !error && <p className="text-sm text-gray-500">Loading...</p>}

      {t && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <Reveal variant="pop"><KpiCard label="Total collected" value={formatKsh(t.collected)} sub={`${t.contributionCount} verified payment(s)`} /></Reveal>
            <Reveal variant="pop" delay={80}><KpiCard label="Remaining" value={formatKsh(t.remaining)} sub={t.overTarget ? 'Target exceeded' : `of ${formatKsh(t.target)}`} tone="gold" /></Reveal>
            <Reveal variant="pop" delay={160}><KpiCard label="Target achieved" value={`${t.percent}%`} sub={t.milestone.reached ? `${t.milestone.percent}% milestone reached` : `${formatKsh(t.milestone.remaining)} to the ${t.milestone.percent}% milestone`} /></Reveal>
            <Reveal variant="pop" delay={240}><KpiCard label="Contributors" value={String(t.contributorCount)} sub="Unique contributors" tone="gray" /></Reveal>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Reveal variant="zoom-in" className="lg:col-span-1">
              <Card title="Percentage achieved" className="h-full">
                <GlowProgressRing percent={t.percent} milestonePercent={t.milestone.percent} />
                <div className="mt-4 text-center text-sm">
                  <p className="text-gray-600"><CountUp value={t.collected} format={(n) => formatKsh(n)} /> raised</p>
                  <p className="mt-1 text-xs text-gray-500">{t.milestone.percent}% milestone = {formatKsh(t.milestone.amount)}{' '}
                    {t.milestone.reached ? <Badge tone="green">Reached</Badge> : days !== null ? <Badge tone={days > 3 ? 'gold' : 'red'}>{days > 0 ? `${days} day(s) left` : 'Offer period ended'}</Badge> : null}
                  </p>
                </div>
              </Card>
            </Reveal>
            <Reveal variant="right" className="lg:col-span-2">
              <Card title="Cumulative collection" className="h-full">
                {ch ? <CumulativeAreaChart data={ch.cumulative} target={t.target} milestoneAmount={t.milestone.amount} /> : <p className="py-16 text-center text-sm text-gray-400">{chartError || 'Loading charts...'}</p>}
                <div className="mt-2"><GlowProgressBar percent={t.percent} milestonePercent={t.milestone.percent} height={14} /></div>
                <p className="mt-1 text-right text-[11px] text-gray-400">{t.lastUpdated ? `Last updated ${formatDateTime(t.lastUpdated)}` : 'No contributions recorded yet'}</p>
              </Card>
            </Reveal>
          </div>

          {chartError && !ch && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{chartError}</p>}

          {ch && (
            <>
              <div className="grid gap-4 lg:grid-cols-2">
                <Reveal variant="left"><Card title="Contributions per week (Mon-Sun)" className="h-full"><WeeklyBarChart data={ch.weekly} /></Card></Reveal>
                <Reveal variant="right"><Card title="Department share of the total" className="h-full"><DepartmentDonut shares={ch.shares} total={ch.total} /></Card></Reveal>
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <Reveal variant="left">
                  <Card title="Departments against their targets" className="h-full">
                    <DepartmentTargetBars departments={ch.departments} />
                    {ch.unallocated > 0 && (
                      <p className="mt-2 text-xs text-gray-500">{formatKsh(ch.unallocated)} is not yet assigned to a department. <Link href="/admin/departments" className="font-semibold text-[#247a58] underline">Assign now</Link></p>
                    )}
                  </Card>
                </Reveal>
                <Reveal variant="right">
                  <Card title={`Sponsorship portions (${ch.portionsAdopted}/${ch.portions.length} adopted)`} className="h-full">
                    <PortionGrid portions={ch.portions} />
                    <p className="mt-3 text-right text-xs"><Link href="/admin/sponsorship" className="font-semibold text-[#247a58] underline">Manage portions</Link></p>
                  </Card>
                </Reveal>
              </div>

              <Reveal variant="up">
                <Card title="Pledged vs received (kept separate from the tally)">
                  <div className="grid gap-6 lg:grid-cols-2">
                    <PledgeVsPaidChart data={ch.pledgesByDept} />
                    <div>
                      <p className="mb-2 text-xs text-gray-500">
                        {ch.pledgeTotals.count} active pledge(s): {formatKsh(ch.pledgeTotals.received)} received of {formatKsh(ch.pledgeTotals.pledged)} promised, {ch.pledgeTotals.fulfilled} fulfilled.
                      </p>
                      {!ch.pledgeList.length ? <p className="py-6 text-center text-sm text-gray-400">No outstanding pledges.</p> : (
                        <ul className="space-y-3">
                          {ch.pledgeList.map((p: any) => (
                            <li key={p.id}>
                              <div className="flex items-baseline justify-between gap-2 text-sm">
                                <span className="font-medium text-gray-900">{p.pledgerName}</span>
                                <span className="text-xs text-gray-500">{formatKsh(p.paid)} / {formatKsh(p.amount)}</span>
                              </div>
                              <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-gray-200"><div className="h-full rounded-full bg-gradient-to-r from-[#d9a441] to-[#247a58] transition-all duration-1000" style={{ width: `${p.percent}%` }} /></div>
                            </li>
                          ))}
                        </ul>
                      )}
                      <p className="mt-3 text-right text-xs"><Link href="/admin/pledges" className="font-semibold text-[#247a58] underline">Manage pledges</Link></p>
                    </div>
                  </div>
                </Card>
              </Reveal>
            </>
          )}

          <Reveal variant="up">
            <Card title="Recent contributions">
              {!ov.recent.length ? <p className="py-4 text-center text-sm text-gray-400">Nothing recorded yet.</p> : (
                <ul className="divide-y divide-gray-100">
                  {ov.recent.map((r: any, i: number) => (
                    <li key={r.id} className="tally-fade-zoom flex flex-col items-start gap-1 break-words py-2.5 text-sm sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2" style={{ animationDelay: `${i * 60}ms` }}>
                      <div>
                        <span className="font-semibold text-gray-900">{formatKsh(r.amount)}</span>{' '}
                        <span className="text-gray-500">- {r.contributorName || 'Not given'}{r.isAnonymous ? ' (anonymous)' : ''} - <code className="text-xs">{r.transactionCode}</code></span>
                      </div>
                      <div className="text-xs text-gray-500">{labelOf(CATEGORIES, r.category)} | {labelOf(DEPARTMENTS, r.department)} | paid {formatDate(r.transactionDate)}</div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </Reveal>
        </>
      )}
    </div>
  )
}