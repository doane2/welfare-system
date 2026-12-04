if (process.env.NODE_ENV !== "production") { require("dotenv").config() }

require("./lib/tallyEnvCheck").run()

const express = require("express")
const cors = require("cors")
const helmet = require("helmet")
const prisma = require("./lib/prisma")

const app = express()
// Render adds 1 proxy hop. Through the Vercel rewrite the real client IP can sit one hop further.
// After launch, check the IP column of the admin audit log: if it shows Vercel's address, set TALLY_TRUST_PROXY=2.
app.set("trust proxy", Number(process.env.TALLY_TRUST_PROXY) || 1)
app.use(helmet())

// CORS: exact origins only in production (TALLY_FRONTEND_URL plus optional comma-separated TALLY_ALLOWED_ORIGINS).
// Localhost is allowed outside production only.
const exactOrigins = [process.env.TALLY_FRONTEND_URL, ...(process.env.TALLY_ALLOWED_ORIGINS || "").split(",")]
  .map((s) => (s || "").trim().replace(/\/+$/, ""))
  .filter(Boolean)
const devOrigins = process.env.NODE_ENV === "production" ? [] : [/^http:\/\/localhost:3001$/]
app.use(cors({
  origin(origin, cb) {
    if (!origin) return cb(null, true)
    if (exactOrigins.includes(origin) || devOrigins.some((rx) => rx.test(origin))) return cb(null, true)
    console.warn(`CORS blocked: ${origin}`)
    cb(null, false)
  },
  credentials: true,
}))
app.use(express.json({ limit: "100kb" }))

// Broad safety net per IP. Login, public forms and imports also have their own tighter limits.
app.use("/api/tally", require("express-rate-limit")({
  windowMs: 15 * 60 * 1000, limit: 600, standardHeaders: true, legacyHeaders: false,
  skip: (req) => req.path === "/public/summary",
  message: { message: "Too many requests. Please slow down." },
}))

app.get("/", (req, res) => res.send("Crater LED Display Mission API Online"))
app.get("/healthz", (req, res) => res.json({ status: "ok" })) // no DB call: use this for Render's health check

// Phase 1+ routes get mounted here, all under /api/tally/*
app.use("/api/tally/auth", require("./routes/tallyAuth"))
app.use("/api/tally/admins", require("./routes/tallyAdmins"))
app.use("/api/tally/audit-logs", require("./routes/tallyAuditLogs"))
app.use("/api/tally/contributions", require("./routes/tallyContributions"))
app.use("/api/tally/public", require("./routes/tallyPublic"))
app.use("/api/tally/dashboard", require("./routes/tallyDashboard"))
app.use("/api/tally/departments", require("./routes/tallyDepartments"))
app.use("/api/tally/sponsorship", require("./routes/tallySponsorship"))
app.use("/api/tally/pledges", require("./routes/tallyPledges"))
app.use("/api/tally/import", require("./routes/tallyImport"))
app.use("/api/tally/reports", require("./routes/tallyReports"))
app.use("/api/tally/updates", require("./routes/tallyUpdates"))
app.use("/api/tally/inquiries", require("./routes/tallyInquiries"))
app.use("/api/tally/verification", require("./routes/tallyVerification"))

app.get("/health", async (req, res) => {
  try { await prisma.$queryRaw`SELECT 1`; res.json({ status: "ok", db: "ok" }) }
  catch (e) { console.error("DB health error:", e.message); res.status(503).json({ status: "degraded", db: "error" }) }
})

app.use((req, res) => res.status(404).json({ message: "Not found" }))
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err && err.type === "entity.parse.failed") return res.status(400).json({ message: "Invalid request body." })
  if (err && err.type === "entity.too.large") return res.status(413).json({ message: "Request is too large." })
  console.error("Unhandled error:", err && err.message)
  res.status(500).json({ message: "Something went wrong. Please try again." })
})

const PORT = process.env.PORT || 5001
const server = app.listen(PORT, "0.0.0.0", () => console.log(`Tally API live on port ${PORT}`))
try { require("./jobs/tallyWeeklyReportJob").start() }
catch (e) { console.error("Weekly report job failed to start:", e.message) }

const shutdown = (sig) => {
  console.log(`${sig} received, shutting down`)
  setTimeout(() => process.exit(1), 10000).unref() // force exit if connections hang
  server.close(async () => {
    try { await require("./lib/tallyRedis").quit() } catch {}
    await prisma.$disconnect().catch(() => {})
    process.exit(0)
  })
}
process.on("unhandledRejection", (r) => console.error("Unhandled rejection:", (r && r.message) || r))
process.on("uncaughtException", (e) => { console.error("Uncaught exception:", e.message); shutdown("uncaughtException") })
process.on("SIGTERM", () => shutdown("SIGTERM"))
process.on("SIGINT", () => shutdown("SIGINT"))