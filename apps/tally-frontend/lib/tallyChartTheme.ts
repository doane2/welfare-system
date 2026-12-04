export const COLORS = { gold: '#d9a441', goldSoft: '#f0d08a', green: '#247a58', greenSoft: '#7fb9a0', grid: '#e5e7eb', mute: '#9ca3af' }

export const DEPT_COLORS: Record<string, string> = {
  MEN: '#247a58', WOMEN: '#d9a441', CHILDREN: '#7fb9a0', YOUTH: '#f0d08a', UNALLOCATED: '#cbd5e1',
}

// 1,250,000 -> 1.25M, 85,000 -> 85k
export const compact = (n: number) => {
  const v = Number(n) || 0
  if (Math.abs(v) >= 1_000_000) return `${Math.round(v / 10_000) / 100}M`
  if (Math.abs(v) >= 1_000) return `${Math.round(v / 100) / 10}k`
  return String(Math.round(v))
}