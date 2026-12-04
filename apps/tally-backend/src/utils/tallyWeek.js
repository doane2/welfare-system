// Monday-Sunday weeks in Africa/Nairobi (UTC+3, no daylight saving).
const OFFSET = 3 * 3600 * 1000
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

const shifted = (d) => new Date(new Date(d).getTime() + OFFSET)
const dayKey = (d) => shifted(d).toISOString().slice(0, 10)
const weekStartKey = (d) => {
  const s = shifted(d)
  s.setUTCDate(s.getUTCDate() - ((s.getUTCDay() + 6) % 7))
  return s.toISOString().slice(0, 10)
}
const addDaysKey = (key, n) => {
  const t = new Date(`${key}T00:00:00Z`)
  t.setUTCDate(t.getUTCDate() + n)
  return t.toISOString().slice(0, 10)
}
const shortLabel = (key) => `${Number(key.slice(8, 10))} ${MON[Number(key.slice(5, 7)) - 1]}`

module.exports = { dayKey, weekStartKey, addDaysKey, shortLabel }