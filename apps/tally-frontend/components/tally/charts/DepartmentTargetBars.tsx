'use client'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from 'recharts'
import { COLORS, compact } from '../../../lib/tallyChartTheme'
import { formatKsh } from '../../../lib/format'

// Horizontal bars: raised (glowing) stacked with what is still to go, against each department's target.
export default function DepartmentTargetBars({ departments }: { departments: { key: string; label: string; target: number; raised: number }[] }) {
  const data = departments.map((d) => ({ label: d.label, raised: Math.min(d.raised, d.target), togo: Math.max(0, d.target - d.raised), over: Math.max(0, d.raised - d.target), target: d.target, actual: d.raised }))
  return (
    <div className="tally-chart-glow h-64 w-full">
      <ResponsiveContainer>
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
          <CartesianGrid stroke={COLORS.grid} strokeDasharray="3 3" horizontal={false} />
          <XAxis type="number" tickFormatter={compact} tick={{ fontSize: 11, fill: COLORS.mute }} tickLine={false} axisLine={false} />
          <YAxis type="category" dataKey="label" tick={{ fontSize: 12, fill: '#374151' }} tickLine={false} axisLine={false} width={64} />
          <Tooltip cursor={{ fill: 'rgba(36,122,88,.06)' }} formatter={(v: any, n: any) => [formatKsh(v), n]} />
          <Legend wrapperStyle={{ fontSize: 11 }} />
          <Bar dataKey="raised" name="Raised" stackId="a" fill={COLORS.green} radius={[6, 0, 0, 6]} animationDuration={1300} />
          <Bar dataKey="over" name="Above target" stackId="a" fill={COLORS.gold} animationDuration={1300} />
          <Bar dataKey="togo" name="Still to go" stackId="a" fill="#e5e7eb" radius={[0, 6, 6, 0]} animationDuration={1300} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}