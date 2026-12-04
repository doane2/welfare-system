export default function KpiCard({ label, value, sub, tone = 'green' }: { label: string; value: string; sub?: string; tone?: 'green' | 'gold' | 'gray' }) {
  const border = tone === 'gold' ? 'border-l-[#d9a441]' : tone === 'gray' ? 'border-l-gray-300' : 'border-l-[#247a58]'
  return (
    <div className={`rounded-2xl border border-gray-200 border-l-4 ${border} bg-white p-4 shadow-sm`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{label}</p>
      <p className="mt-1 text-2xl font-bold text-gray-900">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-gray-500">{sub}</p>}
    </div>
  )
}