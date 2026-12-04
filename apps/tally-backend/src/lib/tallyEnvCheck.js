// Fail fast on unsafe production configuration (Render). Outside production it only warns.
const isProd = process.env.NODE_ENV === "production"

function run() {
  const problems = []
  const warnings = []

  const secret = process.env.TALLY_JWT_SECRET || ""
  if (secret.length < 32) problems.push("TALLY_JWT_SECRET must be at least 32 characters")
  if (/change-me/i.test(secret)) problems.push("TALLY_JWT_SECRET is still the example placeholder")
  if (process.env.JWT_SECRET && secret === process.env.JWT_SECRET) problems.push("TALLY_JWT_SECRET must differ from the welfare JWT_SECRET")

  const db = process.env.TALLY_DATABASE_URL
  if (!db) problems.push("TALLY_DATABASE_URL is missing")
  else {
    try {
      const u = new URL(db)
      if (u.searchParams.get("schema") !== "tally") problems.push("TALLY_DATABASE_URL must contain schema=tally")
      if (!u.hostname.includes("-pooler")) warnings.push("TALLY_DATABASE_URL is not a pooled (-pooler) Neon host")
    } catch { problems.push("TALLY_DATABASE_URL is not a valid URL") }
  }
  const direct = process.env.TALLY_DIRECT_URL
  if (direct) {
    try { if (new URL(direct).searchParams.get("schema") !== "tally") problems.push("TALLY_DIRECT_URL must contain schema=tally") }
    catch { problems.push("TALLY_DIRECT_URL is not a valid URL") }
  } else warnings.push("TALLY_DIRECT_URL is not set (only needed for prisma migrate)")

  if (isProd) {
    const fe = process.env.TALLY_FRONTEND_URL || ""
    if (!fe || /localhost/i.test(fe)) problems.push("TALLY_FRONTEND_URL must be the live portal URL (e.g. https://panel.sdacrater.org)")
    if (!process.env.RESEND_API_KEY) problems.push("RESEND_API_KEY is missing: admin login codes cannot be emailed")
    if (!process.env.TALLY_CONTACT_INBOX) warnings.push("TALLY_CONTACT_INBOX is not set: contact-form emails will not be forwarded")
    if (!process.env.REDIS_URL) warnings.push("REDIS_URL is not set: the public summary is read straight from the database")
  }

  warnings.forEach((w) => console.warn("Tally config warning:", w))
  if (problems.length) {
    problems.forEach((p) => console.error("Tally config ERROR:", p))
    if (isProd) { console.error("Refusing to start with an unsafe configuration."); process.exit(1) }
    console.warn("(continuing because NODE_ENV is not production)")
  }
}

module.exports = { run }
