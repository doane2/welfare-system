// Optional scheduled weekly report snapshot. OFF unless TALLY_AUTO_WEEKLY_REPORT=true.
// Runs Monday 09:00 Nairobi time for the week that just ended, so weekend payments entered on Monday morning are in.
const cron = require("node-cron")
const prisma = require("../lib/prisma")
const { weekEndingKey, keyToDate, buildSnapshot } = require("../services/tallyReportSnapshotService")
const { audit } = require("../services/tallyAuditService")

async function run() {
  const key = weekEndingKey(new Date(Date.now() - 24 * 3600 * 1000))
  const existing = await prisma.tallyWeeklyReport.findUnique({ where: { weekEnding: keyToDate(key) } })
  if (existing) return console.log(`Tally weekly report for ${key} already exists - skipped`)
  const snapshot = await buildSnapshot(key)
  const r = await prisma.tallyWeeklyReport.create({ data: { weekEnding: keyToDate(key), snapshot, generatedById: null } })
  await audit(null, "AUTO_GENERATE_REPORT", "WeeklyReport", r.id, `Week ending ${key}`, null)
  console.log(`Tally weekly report generated for ${key}`)
}

exports.run = run
exports.start = () => {
  if (process.env.TALLY_AUTO_WEEKLY_REPORT !== "true") return
  cron.schedule("0 9 * * 1", () => run().catch((e) => console.error("Tally weekly report job failed:", e.message)), { timezone: "Africa/Nairobi" })
  console.log("Tally weekly report job scheduled (Mondays 09:00 Africa/Nairobi)")
}