const bcrypt = require("bcrypt")
const prisma = require("../lib/prisma")
const cfg = require("../config/tallyConfig")
const policy = require("../lib/tallyPolicy")
const { EMAIL_RX, PHONE_RX, clean, normPhone } = require("../lib/tallyValidators")
const { audit } = require("../services/tallyAuditService")
const mailer = require("../services/tallyAdminMailer")

const SELECT = {
  id: true, fullName: true, email: true, phone: true, role: true, isPrimary: true, isActive: true,
  mustChangePassword: true, inviteExpiry: true, deactivatedAt: true, createdAt: true,
  createdByAdmin: { select: { id: true, fullName: true } },
}

class PolicyError extends Error { constructor(status, message) { super(message); this.status = status } }
const fail = (res, e, label) => {
  if (e instanceof PolicyError) return res.status(e.status).json({ message: e.message })
  console.error(`${label} error:`, e.message)
  return res.status(500).json({ message: "Something went wrong. Please try again." })
}

// Serialises concurrent changes so the cap of 5 can never be exceeded by a race.
// Schema-qualified because raw SQL is not auto-qualified by the adapter.
const lockAdmins = (tx) => tx.$queryRaw`SELECT "id" FROM "tally"."tally_admins" WHERE "isPrimary" = true FOR UPDATE`

async function assertCapacity(tx, excludeId) {
  const used = await tx.tallyAdmin.count({ where: { isActive: true, ...(excludeId && { id: { not: excludeId } }) } })
  if (used >= cfg.MAX_ACTIVE_ADMINS)
    throw new PolicyError(409, `Limit reached: at most ${cfg.MAX_ACTIVE_ADMINS} active administrators (including the primary) are allowed. Deactivate one first.`)
}

function present(u, actor) {
  const status = !u.isActive ? "DEACTIVATED"
    : u.mustChangePassword ? (u.inviteExpiry && u.inviteExpiry < new Date() ? "INVITE_EXPIRED" : "INVITE_PENDING")
    : "ACTIVE"
  return { ...u, label: policy.roleLabel(u), status, canManage: policy.canManage(actor, u).ok }
}

async function loadTarget(id) {
  const t = await prisma.tallyAdmin.findUnique({ where: { id } })
  if (!t) throw new PolicyError(404, "Administrator not found")
  return t
}
function guard(actor, target) {
  const c = policy.canManage(actor, target)
  if (!c.ok) throw new PolicyError(403, c.reason)
}

async function deliverCredentials(admin, tempPassword, inv) {
  const inviteLink = `${policy.frontendUrl()}/admin/accept-invite?token=${inv.token}`
  let emailed = false
  try {
    await mailer.sendAdminInviteEmail({
      email: admin.email, fullName: admin.fullName, roleLabel: policy.roleLabel(admin),
      inviteLink, tempPassword, expiryHours: cfg.INVITE_EXPIRY_HOURS,
    })
    emailed = true
  } catch (e) { console.warn("Invite email not sent:", e.message) }
  const out = { delivery: { email: emailed } }
  // Revealed to the primary admin only when the email could not be delivered
  if (!emailed) out.manualCredentials = { tempPassword, inviteLink, expiresAt: inv.expiry }
  return out
}

// GET /api/tally/admins
exports.listAdmins = async (req, res) => {
  try {
    const admins = await prisma.tallyAdmin.findMany({ select: SELECT, orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }] })
    res.json({
      admins: admins.map((a) => present(a, req.user)),
      limits: { max: cfg.MAX_ACTIVE_ADMINS, used: admins.filter((a) => a.isActive).length },
    })
  } catch (e) { fail(res, e, "listAdmins") }
}

// POST /api/tally/admins
exports.createAdmin = async (req, res) => {
  try {
    const fullName = clean(req.body?.fullName)
    const email = clean(req.body?.email).toLowerCase()
    const phone = normPhone(req.body?.phone)
    if (fullName.length < 2) throw new PolicyError(400, "Full name is required")
    if (!EMAIL_RX.test(email)) throw new PolicyError(400, "A valid email address is required")
    if (!PHONE_RX.test(phone)) throw new PolicyError(400, "A valid phone number is required")
    if (await prisma.tallyAdmin.findUnique({ where: { email }, select: { id: true } }))
      throw new PolicyError(409, "An administrator with this email already exists.")

    const tempPassword = policy.generateTempPassword()
    const inv = policy.newInviteToken()
    const passwordHash = await bcrypt.hash(tempPassword, 10)

    const created = await prisma.$transaction(async (tx) => {
      await lockAdmins(tx)
      await assertCapacity(tx)
      return tx.tallyAdmin.create({
        data: {
          fullName, email, phone, password: passwordHash, role: "FINANCE", isPrimary: false, isActive: true,
          mustChangePassword: true, inviteTokenHash: inv.hash, inviteExpiry: inv.expiry, createdByAdminId: req.user.id,
        },
        select: SELECT,
      })
    }, { maxWait: 10000, timeout: 20000 })

    const delivery = await deliverCredentials({ email, fullName, isPrimary: false }, tempPassword, inv)
    audit(req.user.id, "CREATE_ADMIN", "Admin", created.id, email, req.ip)
    res.status(201).json({ message: "Administrator created", admin: present(created, req.user), ...delivery })
  } catch (e) { fail(res, e, "createAdmin") }
}

// PATCH /api/tally/admins/:id
exports.updateAdmin = async (req, res) => {
  try {
    const target = await loadTarget(req.params.id)
    guard(req.user, target)
    const data = {}
    if (req.body?.fullName !== undefined) {
      const n = clean(req.body.fullName)
      if (n.length < 2) throw new PolicyError(400, "Full name is required")
      data.fullName = n
    }
    if (req.body?.phone !== undefined) {
      const p = normPhone(req.body.phone)
      if (!PHONE_RX.test(p)) throw new PolicyError(400, "A valid phone number is required")
      data.phone = p
    }
    if (!Object.keys(data).length) throw new PolicyError(400, "Nothing to update")
    const updated = await prisma.tallyAdmin.update({ where: { id: target.id }, data, select: SELECT })
    audit(req.user.id, "UPDATE_ADMIN", "Admin", target.id, "Profile updated", req.ip)
    res.json({ message: "Administrator updated", admin: present(updated, req.user) })
  } catch (e) { fail(res, e, "updateAdmin") }
}

// POST /api/tally/admins/:id/deactivate
exports.deactivateAdmin = async (req, res) => {
  try {
    const target = await loadTarget(req.params.id)
    guard(req.user, target)
    if (!target.isActive) throw new PolicyError(400, "Administrator is already deactivated")
    const updated = await prisma.tallyAdmin.update({
      where: { id: target.id },
      data: { isActive: false, deactivatedAt: new Date(), tokenVersion: { increment: 1 }, otpCode: null, otpExpiry: null },
      select: SELECT,
    })
    audit(req.user.id, "DEACTIVATE_ADMIN", "Admin", target.id, target.email, req.ip)
    res.json({ message: "Administrator deactivated. Their sessions have ended.", admin: present(updated, req.user) })
  } catch (e) { fail(res, e, "deactivateAdmin") }
}

// POST /api/tally/admins/:id/reactivate
exports.reactivateAdmin = async (req, res) => {
  try {
    const target = await loadTarget(req.params.id)
    guard(req.user, target)
    if (target.isActive) throw new PolicyError(400, "Administrator is already active")
    const updated = await prisma.$transaction(async (tx) => {
      await lockAdmins(tx)
      await assertCapacity(tx)
      return tx.tallyAdmin.update({
        where: { id: target.id },
        data: { isActive: true, deactivatedAt: null, tokenVersion: { increment: 1 }, failedLoginAttempts: 0, lockedUntil: null },
        select: SELECT,
      })
    }, { maxWait: 10000, timeout: 20000 })
    audit(req.user.id, "REACTIVATE_ADMIN", "Admin", target.id, target.email, req.ip)
    res.json({ message: "Administrator reactivated", admin: present(updated, req.user) })
  } catch (e) { fail(res, e, "reactivateAdmin") }
}

// POST /api/tally/admins/:id/reset-credentials
exports.resetCredentials = async (req, res) => {
  try {
    const target = await loadTarget(req.params.id)
    guard(req.user, target)
    if (!target.isActive) throw new PolicyError(400, "Reactivate this administrator first")
    const tempPassword = policy.generateTempPassword()
    const inv = policy.newInviteToken()
    const updated = await prisma.tallyAdmin.update({
      where: { id: target.id },
      data: {
        password: await bcrypt.hash(tempPassword, 10), mustChangePassword: true, inviteTokenHash: inv.hash, inviteExpiry: inv.expiry,
        tokenVersion: { increment: 1 }, failedLoginAttempts: 0, lockedUntil: null, otpCode: null, otpExpiry: null, otpAttempts: 0,
      },
    })
    const delivery = await deliverCredentials(updated, tempPassword, inv)
    audit(req.user.id, "RESET_ADMIN_CREDENTIALS", "Admin", target.id, target.email, req.ip)
    res.json({ message: "New temporary credentials issued", ...delivery })
  } catch (e) { fail(res, e, "resetCredentials") }
}

// DELETE /api/tally/admins/:id  (only if the admin never acted)
exports.deleteAdmin = async (req, res) => {
  try {
    const target = await loadTarget(req.params.id)
    guard(req.user, target)
    try {
      await prisma.tallyAdmin.delete({ where: { id: target.id } })
    } catch (err) {
      if (err.code === "P2003" || err.code === "P2014")
        throw new PolicyError(409, "This administrator has activity history and cannot be deleted. Deactivate them instead.")
      throw err
    }
    audit(req.user.id, "DELETE_ADMIN", "Admin", target.id, target.email, req.ip)
    res.json({ message: "Administrator deleted" })
  } catch (e) { fail(res, e, "deleteAdmin") }
}