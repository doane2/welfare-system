const crypto = require("crypto")
const cfg = require("../config/tallyConfig")

const sha256 = (v) => crypto.createHash("sha256").update(String(v)).digest("hex")

function safeEqualHex(a, b) {
  const A = Buffer.from(String(a), "hex"), B = Buffer.from(String(b), "hex")
  return A.length === B.length && crypto.timingSafeEqual(A, B)
}

function newInviteToken() {
  const token = crypto.randomBytes(32).toString("hex")
  return { token, hash: sha256(token), expiry: new Date(Date.now() + cfg.INVITE_EXPIRY_HOURS * 3600 * 1000) }
}

function newOtp() {
  const otp = String(crypto.randomInt(0, 1000000)).padStart(6, "0")
  return { otp, hash: sha256(otp), expiry: new Date(Date.now() + cfg.OTP_EXPIRY_MINUTES * 60 * 1000) }
}

function generateTempPassword() {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ"
  const lower = "abcdefghijkmnpqrstuvwxyz"
  const digits = "23456789"
  const special = "@#$%&*!"
  const pick = (set) => set[crypto.randomInt(set.length)]
  const chars = [pick(upper), pick(upper), pick(lower), pick(lower), pick(digits), pick(digits), pick(special)]
  while (chars.length < 12) chars.push(pick(upper + lower + digits))
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1)
    ;[chars[i], chars[j]] = [chars[j], chars[i]]
  }
  return chars.join("")
}

function validatePassword(pw) {
  if (typeof pw !== "string" || pw.length < 10) return "Password must be at least 10 characters"
  if (!/[a-z]/.test(pw) || !/[A-Z]/.test(pw) || !/\d/.test(pw))
    return "Password must include an uppercase letter, a lowercase letter and a number"
  return null
}

// Only the primary admin manages other admins; nobody can modify the primary.
function canManage(actor, target) {
  if (!actor.isPrimary) return { ok: false, reason: "Only the primary administrator can manage administrators." }
  if (target.isPrimary) return { ok: false, reason: "The primary administrator cannot be modified." }
  if (actor.id === target.id) return { ok: false, reason: "You cannot change your own administrator account here." }
  return { ok: true }
}

const roleLabel = (a) => (a.isPrimary ? "Primary Administrator" : "Finance Administrator")
const frontendUrl = () => (process.env.TALLY_FRONTEND_URL || "http://localhost:3001").replace(/\/+$/, "")

module.exports = { sha256, safeEqualHex, newInviteToken, newOtp, generateTempPassword, validatePassword, canManage, roleLabel, frontendUrl }