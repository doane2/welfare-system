const MAX_AMOUNT = 10000000

// Accepts 500, "500", "1,500.50". Returns a number with at most 2 decimals, or null if invalid.
function parseAmount(v) {
  let n
  if (typeof v === "number") n = v
  else if (typeof v === "string") {
    const cleaned = v.replace(/,/g, "").trim()
    if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null
    n = Number(cleaned)
  } else return null
  if (!Number.isFinite(n) || n <= 0 || n > MAX_AMOUNT) return null
  if (Math.abs(Math.round(n * 100) - n * 100) > 1e-6) return null
  return Math.round(n * 100) / 100
}

const num = (d) => (d === null || d === undefined ? 0 : Number(d))
const round1 = (n) => Math.round(n * 10) / 10

module.exports = { MAX_AMOUNT, parseAmount, num, round1 }