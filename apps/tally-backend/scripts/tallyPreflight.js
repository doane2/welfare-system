// Safety check: refuse to run Prisma CLI commands unless the URLs target schema=tally.
// Protects the welfare tables in the public schema from an accidental migrate/db push.
require("dotenv").config()
let ok = true
for (const key of ["TALLY_DATABASE_URL", "TALLY_DIRECT_URL"]) {
  const v = process.env[key]
  if (!v) { console.error(`X ${key} is missing in .env`); ok = false; continue }
  try {
    if (new URL(v).searchParams.get("schema") !== "tally") { console.error(`X ${key} must contain schema=tally`); ok = false }
  } catch { console.error(`X ${key} is not a valid URL`); ok = false }
}
if (!ok) process.exit(1)
console.log("OK: Tally DB URLs point at schema=tally")