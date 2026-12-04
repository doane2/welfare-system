// Optional cache. Shares the welfare Upstash instance; every key is prefixed "tally:".
// If Redis is missing or down, everything still works (straight from the database).
const Redis = require("ioredis")

let client = null
const enabled = () => process.env.REDIS_ENABLED !== "false" && !!process.env.REDIS_URL

function getClient() {
  if (!enabled()) return null
  if (!client) {
    const url = process.env.REDIS_URL
    client = new Redis(url, {
      maxRetriesPerRequest: 2, enableReadyCheck: false, connectTimeout: 5000, commandTimeout: 1500,
      lazyConnect: true, tls: url.startsWith("rediss://") ? {} : undefined,
    })
    client.on("error", (e) => console.error("Tally Redis error:", e.message))
  }
  return client
}

const k = (name) => `tally:${name}`
const KEYS = { PUBLIC_SUMMARY: "public:summary" }

async function cacheGet(name) {
  try { const c = getClient(); if (!c) return null; const raw = await c.get(k(name)); return raw ? JSON.parse(raw) : null }
  catch (e) { console.error(`Tally cache GET failed [${name}]:`, e.message); return null }
}
async function cacheSet(name, value, ttlSeconds = 30) {
  try { const c = getClient(); if (!c) return; await c.setex(k(name), ttlSeconds, JSON.stringify(value)) }
  catch (e) { console.error(`Tally cache SET failed [${name}]:`, e.message) }
}
async function cacheDel(...names) {
  try { const c = getClient(); if (!c) return; await c.del(...names.map(k)) }
  catch (e) { console.error("Tally cache DEL failed:", e.message) }
}

// Call after ANY ledger change (create / edit / void / restore / import)
const invalidateLedgerCaches = () => cacheDel(KEYS.PUBLIC_SUMMARY)

async function quit() {
  try { if (client) await client.quit() } catch (e) { console.error("Tally Redis quit failed:", e.message) }
}

module.exports = { KEYS, cacheGet, cacheSet, cacheDel, invalidateLedgerCaches, quit }