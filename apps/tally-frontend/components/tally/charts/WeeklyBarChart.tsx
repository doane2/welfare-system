'use client'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { COLORS, compact } from '../../../lib/tallyChartTheme'
import { formatKsh } from '../../../lib/format'

export default function WeeklyBarChart({ data }: { data: any[] }) {
  if (!data.length) return <p className="py-16 text-center text-sm text-gray-400">Weekly totals appear once payments are recorded.</p>
  return (
    <div className="tally-chart-glow h-60 w-full sm:h-72">
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="weekFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={COLORS.gold} /><stop offset="100%" stopColor={COLORS.green} /></linearGradient>
          </defs>
          <CartesianGrid stroke={COLORS.grid} strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 11, fill: COLORS.mute }} tickLine={false} axisLine={false} minTickGap={18} />
          <YAxis tickFormatter={compact} tick={{ fontSize: 11, fill: COLORS.mute }} tickLine={false} axisLine={false} width={44} />
          <Tooltip cursor={{ fill: 'rgba(217,164,65,.08)' }} formatter={(v: any, _k: any, p: any) => [`${formatKsh(v)} (${p.payload.count} payment${p.payload.count === 1 ? '' : 's'})`, 'Received']} labelFormatter={(_l, p: any) => (p?.[0] ? `Week ${p[0].payload.label} to ${p[0].payload.weekEnd}` : '')} />
          <Bar dataKey="amount" fill="url(#weekFill)" radius={[8, 8, 0, 0]} maxBarSize={44} animationDuration={1300} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}