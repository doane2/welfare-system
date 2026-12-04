const bcrypt = require("bcrypt")
const jwt = require("jsonwebtoken")
const prisma = require("../lib/prisma")
const cfg = require("../config/tallyConfig")
const policy = require("../lib/tallyPolicy")
const { EMAIL_RX, clean } = require("../lib/tallyValidators")
const { audit } = require("../services/tallyAuditService")
const mailer = require("../services/tallyAdminMailer")

const DUMMY_HASH = bcrypt.hashSync("tally-dummy-password", 10)
const GENERIC = { message: "Invalid email or password." }

const signToken = (a) =>
  jwt.sign({ id: a.id, role: a.role, tv: a.tokenVersion }, process.env.TALLY_JWT_SECRET, { expiresIn: cfg.JWT_EXPIRES, audience: "tally-admin", algorithm: "HS256" })
const publicUser = (a) => ({ id: a.id, fullName: a.fullName, email: a.email, phone: a.phone, role: a.role, isPrimary: a.isPrimary, label: policy.roleLabel(a) })
const maskEmail = (e) => e.replace(/^(.).*(@.*)$/, "$1***$2")
const serverError = (res, e, label) => {
  console.error(`${label} error:`, e.message)
  return res.status(500).json({ message: "Something went wrong. Please try again." })
}

// POST /api/tally/auth/login  -> step 1: password, then an email code is sent
exports.login = async (req, res) => {
  try {
    const email = clean(req.body?.email).toLowerCase()
    const password = typeof req.body?.password === "string" ? req.body.password : ""
    if (!EMAIL_RX.test(email) || !password || password.length > 200 || email.length > 160) return res.status(401).json(GENERIC)

    const admin = await prisma.tallyAdmin.findUnique({ where: { email } })
    if (!admin) { await bcrypt.compare(password, DUMMY_HASH); return res.status(401).json(GENERIC) }

    if (admin.lockedUntil && admin.lockedUntil > new Date()) {
      const mins = Math.ceil((admin.lockedUntil - Date.now()) / 60000)
      return res.status(429).json({ message: `Too many failed attempts. Try again in ${mins} minute(s).` })
    }

    const ok = await bcrypt.compare(password, admin.password)
    if (!ok) {
      const attempts = admin.failedLoginAttempts + 1
      const lock = attempts >= cfg.MAX_FAILED_LOGINS
      await prisma.tallyAdmin.update({
        where: { id: admin.id },
        data: lock ? { failedLoginAttempts: 0, lockedUntil: new Date(Date.now() + cfg.LOCK_MINUTES * 60000) } : { failedLoginAttempts: attempts },
      })
      audit(admin.id, "LOGIN_FAILED", "Admin", admin.id, lock ? "Account locked" : null, req.ip)
      return res.status(401).json(GENERIC)
    }

    if (!admin.isActive) return res.status(401).json({ message: "This account has been deactivated." })
    if (admin.mustChangePassword)
      return res.status(403).json({ code: "INVITE_REQUIRED", message: "Please complete your account setup using the invite link that was sent to you." })

    const { otp, hash, expiry } = policy.newOtp()
    await prisma.tallyAdmin.update({
      where: { id: admin.id },
      data: { failedLoginAttempts: 0, lockedUntil: null, otpCode: hash, otpExpiry: expiry, otpAttempts: 0 },
    })

    let sent = false
    try {
      await mailer.sendOtpEmail({ email: admin.email, fullName: admin.fullName, otp, expiryMins: cfg.OTP_EXPIRY_MINUTES })
      sent = true
    } catch (e) { console.warn("OTP email not sent:", e.message) }

    if (!sent) {
      if (process.env.NODE_ENV === "production") {
        await prisma.tallyAdmin.update({ where: { id: admin.id }, data: { otpCode: null, otpExpiry: null } })
        return res.status(503).json({ message: "We could not send the verification code. Please try again shortly." })
      }
      console.log(`[DEV ONLY] Login code for ${admin.email}: ${otp}`)
    }

    res.json({ otpRequired: true, email: maskEmail(admin.email), message: "A verification code has been sent to your email." })
  } catch (e) { serverError(res, e, "login") }
}

// POST /api/tally/auth/verify-otp  -> step 2: code, then the session token is issued
exports.verifyOtp = async (req, res) => {
  try {
    const email = clean(req.body?.email).toLowerCase()
    const otp = clean(req.body?.otp)
    const admin = email ? await prisma.tallyAdmin.findUnique({ where: { email } }) : null
    const expired = { message: "The code is invalid or has expired. Please log in again." }

    if (!admin || !admin.isActive || !admin.otpCode || !admin.otpExpiry || admin.otpExpiry < new Date()) return res.status(401).json(expired)

    // Claim one attempt atomically BEFORE checking the code, so parallel guesses cannot exceed the limit
    const claimed = await prisma.tallyAdmin.updateMany({
      where: { id: admin.id, otpAttempts: { lt: cfg.MAX_OTP_ATTEMPTS } },
      data: { otpAttempts: { increment: 1 } },
    })
    if (claimed.count === 0) {
      await prisma.tallyAdmin.update({ where: { id: admin.id }, data: { otpCode: null, otpExpiry: null, otpAttempts: 0 } })
      audit(admin.id, "OTP_LOCKED", "Admin", admin.id, "Too many incorrect codes", req.ip)
      return res.status(429).json({ message: "Too many incorrect codes. Please log in again." })
    }

    if (!/^\d{6}$/.test(otp) || !policy.safeEqualHex(policy.sha256(otp), admin.otpCode)) {
      audit(admin.id, "OTP_FAILED", "Admin", admin.id, null, req.ip)
      return res.status(401).json({ message: "Incorrect code. Please try again." })
    }

    await prisma.tallyAdmin.update({ where: { id: admin.id }, data: { otpCode: null, otpExpiry: null, otpAttempts: 0 } })
    audit(admin.id, "LOGIN", "Admin", admin.id, null, req.ip)
    res.json({ token: signToken(admin), user: publicUser(admin) })
  } catch (e) { serverError(res, e, "verifyOtp") }
}

// GET /api/tally/auth/profile
exports.profile = async (req, res) => {
  res.json({ user: publicUser(req.user) })
}

// PUT /api/tally/auth/change-password
exports.changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {}
    const admin = await prisma.tallyAdmin.findUnique({ where: { id: req.user.id } })
    if (!admin || typeof currentPassword !== "string" || !(await bcrypt.compare(currentPassword, admin.password)))
      return res.status(400).json({ message: "Current password is incorrect." })
    const problem = policy.validatePassword(newPassword)
    if (problem) return res.status(400).json({ message: problem })
    if (newPassword === currentPassword) return res.status(400).json({ message: "New password must be different from the current one." })

    const updated = await prisma.tallyAdmin.update({
      where: { id: admin.id },
      data: { password: await bcrypt.hash(newPassword, 10), tokenVersion: { increment: 1 } },
    })
    audit(admin.id, "CHANGE_PASSWORD", "Admin", admin.id, null, req.ip)
    // other sessions end; hand back a fresh token so this one continues
    res.json({ message: "Password changed.", token: signToken(updated) })
  } catch (e) { serverError(res, e, "changePassword") }
}

// POST /api/tally/auth/accept-invite
exports.acceptInvite = async (req, res) => {
  try {
    const { token, tempPassword, newPassword } = req.body || {}
    const bad = { message: "This invitation is invalid or has expired. Ask the primary administrator for a new one." }
    if (typeof token !== "string" || token.length < 20 || typeof tempPassword !== "string") return res.status(400).json(bad)

    const admin = await prisma.tallyAdmin.findFirst({ where: { inviteTokenHash: policy.sha256(token), isActive: true } })
    if (!admin || !admin.inviteExpiry || admin.inviteExpiry < new Date()) return res.status(400).json(bad)
    if (!(await bcrypt.compare(tempPassword, admin.password))) return res.status(400).json({ message: "The temporary password is incorrect." })

    const problem = policy.validatePassword(newPassword)
    if (problem) return res.status(400).json({ message: problem })
    if (newPassword === tempPassword) return res.status(400).json({ message: "Choose a password different from the temporary one." })

    await prisma.tallyAdmin.update({
      where: { id: admin.id },
      data: {
        password: await bcrypt.hash(newPassword, 10), mustChangePassword: false,
        inviteTokenHash: null, inviteExpiry: null, tokenVersion: { increment: 1 }, failedLoginAttempts: 0, lockedUntil: null,
      },
    })
    audit(admin.id, "ACCEPT_INVITE", "Admin", admin.id, null, req.ip)
    res.json({ message: "Your account is ready. You can now log in." })
  } catch (e) { serverError(res, e, "acceptInvite") }
}