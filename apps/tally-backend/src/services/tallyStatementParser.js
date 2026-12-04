// Reads M-Pesa statements (PDF / CSV / Excel) into normalised transaction records.
// PDF text is rebuilt line by line from text positions; every format then goes through the same record parser.
const { HttpError } = require("../lib/tallyHttp")

// Receipt code + date at the start of a row. Dates: 2026-03-12 or 12-03-2026 / 12/03/2026, time optional.
const START = /^\s*([A-Z][A-Z0-9]{9})\s+(?:(\d{4})-(\d{2})-(\d{2})|(\d{2})[-\/](\d{2})[-\/](\d{4}))(?:[ T]+(\d{1,2}:\d{2}(?::\d{2})?))?/
const NOISE = /^(receipt\s*no|completion\s*time|details\s+transaction|page\s+\d+|.*\bpage\s+\d+\s+of\s+\d+\s*$|statement\s+(period|verification)|disclaimer|this\s+statement)/i
const AMOUNT_RX = /-?\d{1,3}(?:,\d{3})+\.\d{2}|-?\d+\.\d{2}/g
const STATUS_RX = /\b(COMPLETED|FAILED|SUCCESS(?:FUL)?|REVERSED|PENDING)\b/gi
const DEBIT_RX = /\b(payment to|paybill to|pay bill (?:online )?to|transfer to|sent to|withdraw\w*|charge|airtime|buy goods|business payment to|merchant payment to|customer payment to)\b/i
const CREDIT_RX = /\b(from|received|deposit|funds received)\b/i
const REVERSAL_RX = /\b(reversal|reversed|failed)\b/i

const amountsIn = (s) => (s.match(AMOUNT_RX) || []).map((x) => Number(x.replace(/,/g, "")))

// ---- reference matching: "Panel-26", "panel 26", "PANEL26" are exact; "Panel-2", "Panel-260", "Panel" are near-misses ----
function refInfo(text) {
  const rx = /(?<![A-Za-z])panel(?![A-Za-z])[\s_.\-]*(\d*)/gi
  let m
  let near = null
  while ((m = rx.exec(text))) {
    if (m[1] === "26") return { kind: "exact", shown: "Panel-26" }
    if (!near) near = m[0].trim().slice(0, 30)
  }
  return near ? { kind: "near", shown: near } : { kind: "none", shown: null }
}

function extractName(details) {
  const m = /-\s+([A-Za-z][A-Za-z .'\-]{1,60}?)\s*(?:\bAcc\b|A\/C|\bAccount\b|\bRef\b|$)/i.exec(details || "")
  if (!m) return null
  const n = m[1].trim().replace(/\s+/g, " ")
  if (n.length < 2) return null
  return n.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase())
}

function buildRecord(r, n) {
  const m = r.m
  const full = r.parts.join(" ")
  const after = full.slice(m[0].length).trim()
  const code = m[1]

  const y = m[2] || m[7]
  const mo = m[3] || m[6]
  const d = m[4] || m[5]
  const tp = (m[8] || "00:00:00").split(":")
  while (tp.length < 3) tp.push("00")
  const iso = `${y}-${mo}-${d}T${tp.map((x) => x.padStart(2, "0")).join(":")}+03:00`
  const when = new Date(iso)
  const dateOk = !Number.isNaN(when.getTime())

  const firstAmt = after.search(AMOUNT_RX)
  const details = (firstAmt >= 0 ? after.slice(0, firstAmt) : after)
    .replace(/^(\d{4}-\d{2}-\d{2}[ T]+\d{2}:\d{2}(?::\d{2})?\s*)+/, "")
    .replace(STATUS_RX, " ").replace(/\s+/g, " ").trim()

  const nums = amountsIn(after)
  const ref = refInfo(full)

  let amount = null
  let direction = null
  if (nums.length >= 3) {
    const t = nums.slice(-3) // paid in, withdrawn, balance
    if (t[0] > 0 && !(t[1] > 0)) { direction = "credit"; amount = t[0] }
    else if (t[1] > 0 && !(t[0] > 0)) { direction = "debit"; amount = t[1] }
  }
  if (amount === null && nums.length) {
    amount = nums[nums.length >= 3 ? nums.length - 3 : 0]
    if (amount < 0) { direction = "debit"; amount = Math.abs(amount) }
    else {
      const di = details.search(DEBIT_RX)
      const ci = details.search(CREDIT_RX)
      if (di >= 0 && (ci < 0 || di < ci)) direction = "debit"
      else if (ci >= 0) direction = "credit"
      else direction = ref.kind === "exact" ? "credit" : "unknown"
    }
  }

  let error = null
  if (!dateOk) error = "The payment date could not be read."
  else if (amount === null) error = "The amount could not be read."

  return {
    rowNumber: n, transactionCode: code, transactionDate: dateOk ? when : null, amount, direction,
    refKind: ref.kind, reference: ref.shown, reversal: REVERSAL_RX.test(details),
    payerName: extractName(details), payerDetails: details.slice(0, 200), error,
  }
}

function parseLines(lines) {
  const recs = []
  let cur = null
  for (const raw of lines) {
    const line = String(raw).replace(/\s+/g, " ").trim()
    if (!line) continue
    const m = START.exec(line)
    if (m && /\d/.test(m[1])) { cur = { m, parts: [line] }; recs.push(cur) }
    else if (cur && !NOISE.test(line)) cur.parts.push(line)
  }
  return recs.map((r, i) => buildRecord(r, i + 1))
}

// ---- PDF: rebuild text lines from item positions ----
function itemsToLines(items) {
  const its = items
    .filter((i) => typeof i.str === "string" && i.str.trim() !== "")
    .map((i) => ({ s: i.str, x: i.transform[4], y: i.transform[5], w: i.width || 0 }))
  its.sort((a, b) => b.y - a.y || a.x - b.x)
  const rows = []
  for (const it of its) {
    const row = rows[rows.length - 1]
    if (row && Math.abs(row.y - it.y) <= 3) row.items.push(it)
    else rows.push({ y: it.y, items: [it] })
  }
  return rows.map((r) => {
    r.items.sort((a, b) => a.x - b.x)
    let out = ""
    let end = null
    for (const it of r.items) {
      if (end !== null && it.x - end > 1.5 && !out.endsWith(" ") && !it.s.startsWith(" ")) out += " "
      out += it.s
      end = it.x + it.w
    }
    return out
  })
}

async function extractPdfLines(buffer, password) {
  const pdfjs = require("pdfjs-dist/legacy/build/pdf.js")
  let doc
  try {
    doc = await pdfjs.getDocument({
      data: new Uint8Array(buffer), password: password || undefined,
      useSystemFonts: true, disableFontFace: true, isEvalSupported: false, verbosity: 0,
    }).promise
  } catch (e) {
    if (e && e.name === "PasswordException") {
      if (e.code === 2) throw new HttpError(422, "The statement password is incorrect. Please check it and try again.", { code: "WRONG_PASSWORD" })
      throw new HttpError(422, "This PDF is password protected. Enter the statement password and upload again.", { code: "PASSWORD_REQUIRED" })
    }
    if (e && (e.name === "InvalidPDFException" || e.name === "FormatError")) throw new HttpError(422, "This file is not a valid PDF.", { code: "BAD_FILE" })
    throw e
  }
  const lines = []
  try {
    const pages = Math.min(doc.numPages, 300)
    for (let p = 1; p <= pages; p++) {
      const page = await doc.getPage(p)
      const tc = await page.getTextContent()
      lines.push(...itemsToLines(tc.items))
      page.cleanup()
    }
  } finally {
    await doc.destroy().catch(() => {})
  }
  return lines
}

// ---- CSV / Excel: every row becomes one text line, then the same record parser runs ----
function csvLines(buffer) {
  const Papa = require("papaparse")
  const r = Papa.parse(buffer.toString("utf8").replace(/^\uFEFF/, ""), { skipEmptyLines: true })
  return r.data.map((row) => row.join(" "))
}

const pad2 = (n) => String(n).padStart(2, "0")
function cellText(cell) {
  const v = cell.value
  if (v instanceof Date) return `${v.getUTCFullYear()}-${pad2(v.getUTCMonth() + 1)}-${pad2(v.getUTCDate())} ${pad2(v.getUTCHours())}:${pad2(v.getUTCMinutes())}:${pad2(v.getUTCSeconds())}`
  if (typeof v === "number") return Math.abs(v) < 1e9 ? v.toFixed(2) : String(v)
  return String(cell.text ?? "").trim()
}
async function excelLines(buffer) {
  const ExcelJS = require("exceljs")
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buffer)
  const out = []
  wb.eachSheet((ws) => ws.eachRow({ includeEmpty: false }, (row) => {
    const cells = []
    row.eachCell({ includeEmpty: false }, (c) => cells.push(cellText(c)))
    out.push(cells.join(" "))
  }))
  return out
}

async function readLines({ buffer, ext, password }) {
  if (ext === "pdf") return extractPdfLines(buffer, password)
  if (ext === "csv") return csvLines(buffer)
  if (ext === "xlsx") return excelLines(buffer)
  throw new HttpError(400, "Please upload a PDF, CSV or Excel (.xlsx) statement.")
}

async function readStatement(opts) { return parseLines(await readLines(opts)) }

module.exports = { readStatement, readLines, parseLines, extractName, refInfo }