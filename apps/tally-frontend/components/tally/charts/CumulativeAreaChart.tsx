'use client'
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { COLORS, compact } from '../../../lib/tallyChartTheme'
import { formatKsh } from '../../../lib/format'

export default function CumulativeAreaChart({ data, target, milestoneAmount }: { data: any[]; target: number; milestoneAmount?: number }) {
  if (!data.length) return <p className="py-16 text-center text-sm text-gray-400">No contributions yet. The curve appears with the first payment.</p>
  return (
    <div className="tally-chart-glow h-60 w-full sm:h-72">
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="cumFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={COLORS.gold} stopOpacity={0.55} /><stop offset="100%" stopColor={COLORS.green} stopOpacity={0.05} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke={COLORS.grid} strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 11, fill: COLORS.mute }} tickLine={false} axisLine={false} minTickGap={24} />
          <YAxis tickFormatter={compact} tick={{ fontSize: 11, fill: COLORS.mute }} tickLine={false} axisLine={false} width={44} domain={[0, (max: number) => Math.max(max, target * 0.4)]} />
          <Tooltip formatter={(v: any, k: any) => [formatKsh(v), k === 'total' ? 'Total so far' : 'That day']} labelFormatter={(l) => `Paid by ${l}`} />
          {milestoneAmount ? <ReferenceLine y={milestoneAmount} stroke={COLORS.gold} strokeDasharray="5 4" label={{ value: 'Milestone', fontSize: 10, fill: COLORS.gold, position: 'insideTopLeft' }} /> : null}
          <ReferenceLine y={target} stroke={COLORS.green} strokeDasharray="5 4" label={{ value: 'Target', fontSize: 10, fill: COLORS.green, position: 'insideBottomLeft' }} />
          <Area type="monotone" dataKey="total" stroke={COLORS.green} strokeWidth={3} fill="url(#cumFill)" animationDuration={1500} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}