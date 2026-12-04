'use client'
import Section, { Heading } from './Section'
import Reveal from './Reveal'
import GlowProgressBar from '../charts/GlowProgressBar'
import { formatKsh } from '../../../lib/format'
import { DEPARTMENT_FALLBACK, SECTION_BG, type DepartmentProgress, type PublicSummary } from '../../../lib/tallySite'

export default function DepartmentTargets({ data }: { data: PublicSummary | null }) {
  const depts: DepartmentProgress[] = data?.departments && data.departments.length
    ? data.departments
    : DEPARTMENT_FALLBACK.map((d) => ({ ...d, raised: 0, percent: 0 }))
  const totalTarget = depts.reduce((s, d) => s + d.target, 0)

  return (
    <Section id="departments" tone="soft" bg={SECTION_BG.departments}>
      <Heading
        eyebrow="Departmental targets"
        title="Every department. One shared vision."
        intro="The church has identified departmental mobilisation targets to encourage collective participation."
      />

      <div className="grid gap-5 sm:grid-cols-2">
        {depts.map((d, i) => (
          <Reveal key={d.key} variant={i % 2 === 0 ? 'left' : 'right'} delay={i * 90}>
            <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-md">
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <h3 className="text-lg font-bold text-gray-900">{d.label}</h3>
                <p className="text-sm font-semibold text-gray-500">Target {formatKsh(d.target)}</p>
              </div>
              <GlowProgressBar percent={d.percent} height={16} />
              <div className="mt-2 flex items-center justify-between text-sm">
                <span className="font-semibold text-[#247a58]">{formatKsh(d.raised)}</span>
                <span className="font-bold text-[#d9a441]">{d.percent}%</span>
              </div>
            </div>
          </Reveal>
        ))}
      </div>

      <Reveal variant="up" delay={150}>
        <div className="mx-auto mt-6 max-w-2xl rounded-2xl border border-gray-200 bg-white px-5 py-4 text-center shadow-sm">
          <p className="text-sm text-gray-700"><strong>Combined departmental target:</strong> {formatKsh(totalTarget)}</p>
          {data && (data.unallocated ?? 0) > 0 && (
            <p className="mt-1 text-xs text-gray-500">{formatKsh(data.unallocated)} received is still being assigned to a department. It already counts toward the overall total and is never counted twice.</p>
          )}
        </div>
      </Reveal>
    </Section>
  )
}