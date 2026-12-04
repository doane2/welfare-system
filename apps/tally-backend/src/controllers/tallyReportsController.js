// Tally Reports: weekly snapshots (immutable) and PDF generation.
const prisma = require("../lib/prisma")
const { HttpError, fail } = require("../lib/tallyHttp")
const { clean } = require("../lib/tallyValidators")
const { num } = require("../utils/tallyMoney")
const { audit } = require("../services/tallyAuditService")
const { weekEndingKey, keyToDate, dateToKey, isFutureWeek, buildSnapshot } = require("../services/tallyReportSnapshotService")
const { buildWeeklyPdf } = require("../services/tallyPdfReportService")

const row = (r) => {
  const s = r.snapshot || {}
  return {
    id: r.id, weekEnding: dateToKey(r.weekEnding), collected: num(s.collected), newTotal: num(s.newTotal),
    newCount: s.newCount || 0, percent: s.percent || 0, hasMessage: !!s.committeeMessage, createdAt: r.createdAt,
  }
}

// GET /api/tally/reports
exports.list = async (req, res) => {
  try {
    const items = await prisma.tallyWeeklyReport.findMany({ orderBy: { weekEnding: "desc" }, take: 60 })
    res.json({ items: items.map(row), suggestedWeekEnding: weekEndingKey(new Date()) })
  } catch (e) { fail(res, e, "listReports") }
}

// POST /api/tally/reports/generate   { weekEnding?: "YYYY-MM-DD", committeeMessage?, regenerate? }
exports.generate = async (req, res) => {
  try {
    const b = req.body || {}
    let key
    if (b.weekEnding) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.weekEnding)) || Number.isNaN(new Date(`${b.weekEnding}T00:00:00Z`).getTime()))
        throw new HttpError(400, "Choose a valid week-ending date.")
      key = weekEndingKey(new Date(`${b.weekEnding}T00:00:00Z`))
    } else key = weekEndingKey(new Date())
    if (isFutureWeek(key)) throw new HttpError(400, "That week has not started yet.")

    const existing = await prisma.tallyWeeklyReport.findUnique({ where: { weekEnding: keyToDate(key) } })
    if (existing && !b.regenerate)
      throw new HttpError(409, "A report for this week already exists. Reports are snapshots; only the primary administrator can regenerate one.", { code: "REPORT_EXISTS" })
    if (existing && !req.user.isPrimary) throw new HttpError(403, "Only the primary administrator can regenerate an existing report.")

    const snapshot = await buildSnapshot(key, { committeeMessage: clean(b.committeeMessage).slice(0, 1500) })
    const report = existing
      ? await prisma.tallyWeeklyReport.update({ where: { id: existing.id }, data: { snapshot, generatedById: req.user.id } })
      : await prisma.tallyWeeklyReport.create({ data: { weekEnding: keyToDate(key), snapshot, generatedById: req.user.id } })

    await audit(req.user.id, existing ? "REGENERATE_REPORT" : "GENERATE_REPORT", "WeeklyReport", report.id, `Week ending ${key}`, req.ip)
    res.status(existing ? 200 : 201).json({ message: existing ? "Report regenerated." : "Report generated.", report: row(report) })
  } catch (e) { fail(res, e, "generateReport") }
}

// GET /api/tally/reports/:id
exports.get = async (req, res) => {
  try {
    const r = await prisma.tallyWeeklyReport.findUnique({ where: { id: req.params.id } })
    if (!r) throw new HttpError(404, "Report not found.")
    res.json({ report: row(r), snapshot: r.snapshot })
  } catch (e) { fail(res, e, "getReport") }
}

let publicPdfCache = null // latest public PDF, keyed by report id + snapshot timestamp

const sendPdf = (res, buf, filename, inline) => {
  res.set({
    "Content-Type": "application/pdf",
    "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${filename}"`,
    "Content-Length": buf.length,
    "Cache-Control": "private, no-store",
  })
  res.send(buf)
}

// GET /api/tally/reports/:id/pdf?audience=admin|public
exports.pdf = async (req, res) => {
  try {
    const r = await prisma.tallyWeeklyReport.findUnique({ where: { id: req.params.id } })
    if (!r) throw new HttpError(404, "Report not found.")
    const audience = req.query.audience === "public" ? "public" : "admin"
    const buf = await buildWeeklyPdf(r.snapshot, { audience })
    sendPdf(res, buf, `crater-led-report-${dateToKey(r.weekEnding)}${audience === "public" ? "-public" : ""}.pdf`, false)
  } catch (e) { fail(res, e, "reportPdf") }
}

// GET /api/tally/public/report/latest.pdf   (aggregates only, no names)
exports.publicLatestPdf = async (req, res) => {
  try {
    const r = await prisma.tallyWeeklyReport.findFirst({ orderBy: { weekEnding: "desc" } })
    if (!r) return res.status(404).json({ message: "No weekly report has been published yet." })
    const key = `${r.id}:${(r.snapshot && r.snapshot.generatedAt) || ""}`
    let buf
    if (publicPdfCache && publicPdfCache.key === key) buf = publicPdfCache.buf
    else { buf = await buildWeeklyPdf(r.snapshot, { audience: "public" }); publicPdfCache = { key, buf } }
    sendPdf(res, buf, `crater-led-report-${dateToKey(r.weekEnding)}.pdf`, true)
  } catch (e) { fail(res, e, "publicReportPdf") }
}