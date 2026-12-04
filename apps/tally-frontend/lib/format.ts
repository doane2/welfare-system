export const formatKsh = (n: number | string | null | undefined) =>
  `KSh ${Number(n || 0).toLocaleString('en-KE', { maximumFractionDigits: 2 })}`

export const formatDate = (d: string | Date) =>
  new Date(d).toLocaleDateString('en-KE', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Africa/Nairobi' })

export const formatDateTime = (d: string | Date) =>
  new Date(d).toLocaleString('en-KE', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Nairobi' })