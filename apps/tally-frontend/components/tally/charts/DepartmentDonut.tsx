'use client'
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { DEPT_COLORS } from '../../../lib/tallyChartTheme'
import { formatKsh } from '../../../lib/format'

export default function DepartmentDonut({ shares, total }: { shares: { key: string; label: string; value: number }[]; total: number }) {
  if (!total) return <p className="py-16 text-center text-sm text-gray-400">Department shares appear once payments are recorded.</p>
  const data = shares.filter((s) => s.value > 0)
  return (
    <div>
      <div className="tally-chart-glow relative h-60 w-full">
        <ResponsiveContainer>
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="label" innerRadius="62%" outerRadius="88%" paddingAngle={2} stroke="#fff" strokeWidth={2} animationDuration={1300}>
              {data.map((s) => <Cell key={s.key} fill={DEPT_COLORS[s.key]} />)}
            </Pie>
            <Tooltip formatter={(v: any, n: any) => [`${formatKsh(v)} (${Math.round((Number(v) / total) * 1000) / 10}%)`, n]} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <p className="text-[11px] uppercase tracking-wide text-gray-500">Total</p>
          <p className="text-base font-bold text-gray-900 sm:text-lg">{formatKsh(total)}</p>
        </div>
      </div>
      <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs text-gray-700">
        {shares.map((s) => (
          <li key={s.key} className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: DEPT_COLORS[s.key] }} />{s.label}</span>
            <span className="font-semibold">{Math.round((s.value / total) * 1000) / 10}%</span>
          </li>
        ))}
      </ul>
    </div>
  )
}