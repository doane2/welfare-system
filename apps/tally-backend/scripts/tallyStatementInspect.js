// Test a real statement WITHOUT touching the database.
// Usage:  node scripts/tallyStatementInspect.js "C:\path\statement.pdf" "pdf-password"
// Names and phone numbers are masked in the output, so it is safe to share.
const fs = require("fs")
const path = require("path")
const parser = require("../src/services/tallyStatementParser")

const mask = (s) => String(s || "").replace(/[\d*+]{9,}/g, "PHONE").replace(/-\s+[A-Za-z][A-Za-z .'\-]{1,60}?(?=\s*(?:Acc\b|A\/C|Account\b|Ref\b|$))/i, "- NAME")

;(async () => {
  const [file, password] = process.argv.slice(2)
  if (!file) { console.log('Usage: node scripts/tallyStatementInspect.js "<file>" "<password>"'); process.exit(1) }
  const ext = path.extname(file).slice(1).toLowerCase()
  const lines = await parser.readLines({ buffer: fs.readFileSync(file), ext, password })
  console.log(`--- ${lines.length} text line(s). First 45 (masked): ---`)
  lines.slice(0, 45).forEach((l, i) => console.log(`${String(i + 1).padStart(3)}| ${mask(l)}`))

  const recs = parser.parseLines(lines)
  const by = { exact: 0, near: 0, none: 0 }
  recs.forEach((r) => { by[r.refKind] += 1 })
  const dir = {}
  recs.forEach((r) => { dir[r.direction || "none"] = (dir[r.direction || "none"] || 0) + 1 })
  console.log(`\n--- ${recs.length} record(s) found. Reference: exact=${by.exact} near=${by.near} none=${by.none}. Direction: ${JSON.stringify(dir)} ---`)
  recs.filter((r) => r.refKind !== "none").slice(0, 8).forEach((r) => {
    console.log(JSON.stringify({ n: r.rowNumber, code: r.transactionCode, date: r.transactionDate && r.transactionDate.toISOString(), amount: r.amount, dir: r.direction, ref: r.reference, reversal: r.reversal, details: mask(r.payerDetails), error: r.error }))
  })
})().catch((e) => { console.error("FAILED:", e.code || "", e.message); process.exit(1) })