'use client'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { COLORS, compact } from '../../../lib/tallyChartTheme'
import { formatKsh } from '../../../lib/format'

// Clustered bars per department: promised vs actually received. Pledges never count toward the tally.
export default function PledgeVsPaidChart({ data }: { data: { label: string; pledged: number; received: number }[] }) {
  const rows = data.filter((d) => d.pledged > 0 || d.received > 0)
  if (!rows.length) return <p className="py-16 text-center text-sm text-gray-400">No pledges recorded yet.</p>
  return (
    <div className="tally-chart-glow h-64 w-full">
      <ResponsiveContainer>
        <BarChart data={rows} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={COLORS.grid} strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 11, fill: COLORS.mute }} tickLine={false} axisLine={false} />
          <YAxis tickFormatter={compact} tick={{ fontSize: 11, fill: COLORS.mute }} tickLine={false} axisLine={false} width={44} />
          <Tooltip cursor={{ fill: 'rgba(217,164,65,.08)' }} formatter={(v: any, n: any) => [formatKsh(v), n]} />
          <Legend wrapperStyle={{ fontSize: 11 }} />
          <Bar dataKey="pledged" name="Pledged" fill={COLORS.gold} radius={[6, 6, 0, 0]} maxBarSize={34} animationDuration={1300} />
          <Bar dataKey="received" name="Received" fill={COLORS.green} radius={[6, 6, 0, 0]} maxBarSize={34} animationDuration={1300} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}