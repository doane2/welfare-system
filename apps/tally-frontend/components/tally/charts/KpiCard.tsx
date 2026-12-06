export default function KpiCard({ label, value, sub, tone = 'green' }: { label: string; value: string; sub?: string; tone?: 'green' | 'gold' | 'gray' }) {
  const border = tone === 'gold' ? 'border-l-[#d9a441]' : tone === 'gray' ? 'border-l-gray-300' : 'border-l-[#247a58]'
  return (
    <div className={`min-w-0 rounded-2xl border border-gray-200 border-l-4 ${border} bg-white p-3 shadow-sm sm:p-4`}>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 sm:text-xs">{label}</p>
      <p className="mt-1 break-words text-lg font-bold leading-tight text-gray-900 sm:text-xl xl:text-2xl">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-gray-500">{sub}</p>}
    </div>
  )
}