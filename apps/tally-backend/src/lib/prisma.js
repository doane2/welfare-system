// Tally Prisma client: own generated client + own Postgres schema ("tally") on the shared Neon database.
const { PrismaClient } = require("../generated/prisma")
const { PrismaPg } = require("@prisma/adapter-pg")
const { Pool } = require("pg")

const SCHEMA = "tally"

// pg ignores ?schema=, so strip it and pass the schema to the adapter explicitly
function cleanUrl(raw) {
  try { const u = new URL(raw); u.searchParams.delete("schema"); return u.toString() } catch { return raw }
}

const pool = new Pool({
  connectionString: cleanUrl(process.env.TALLY_DATABASE_URL),
  max: 5,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 15000, // Neon may need a few seconds to wake from idle
  ssl: { rejectUnauthorized: false },
})

// Neon drops idle connections; without this handler an idle-client error would crash the process
pool.on("error", (e) => console.error("Tally pg pool error:", e.message))

const adapter = new PrismaPg(pool, { schema: SCHEMA })

let prisma
if (process.env.NODE_ENV === "production") {
  prisma = new PrismaClient({ adapter })
} else {
  if (!global.tallyPrisma) global.tallyPrisma = new PrismaClient({ adapter })
  prisma = global.tallyPrisma
}

module.exports = prisma