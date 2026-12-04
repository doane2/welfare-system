const prisma = require("../lib/prisma")
const { clean, normPhone, normalizeCode, isValidCode, PHONE_RX } = require("../lib/tallyValidators")
const { parseAmount, num } = require("../utils/tallyMoney")
const { audit } = require("../services/tallyAuditService")
const { dayKey } = require("../utils/tallyWeek")
const { getCampaign } = require("../services/tallyTotalsService")
const { invalidateLedgerCaches } = require("../lib/tallyRedis")

// PLEDGE_PAYMENT is added later, together with pledge management
const CATEGORIES = ["GENERAL", "ADOPT_SECTION", "ADOPT_SCREEN", "FIFTY_PERSON_CHALLENGE", "HUNDRED_PERSON_CHALLENGE", "INDIVIDUAL_GROUP"]
const DEPARTMENTS = ["MEN", "WOMEN", "CHILDREN", "YOUTH", "UNALLOCATED"]

class HttpError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra }
}
const fail = (res, e, label) => {
  if (e instanceof HttpError) return res.status(e.status).json({ message: e.message, ...(e.extra || {}) })
  console.error(`${label} error:`, e.message)
  return res.status(500).json({ message: "Something went wrong. Please try again." })
}

const INCLUDE = { recordedBy: { select: { fullName: true } }, voidedBy: { select: { fullName: true } } }

const present = (c) => ({
  id: c.id, transactionCode: c.transactionCode, amount: num(c.amount), transactionDate: c.transactionDate, recordedAt: c.recordedAt,
  category: c.category, department: c.department, contributorName: c.contributorName, contributorPhone: c.contributorPhone,
  isAnonymous: c.isAnonymous, notes: c.notes, status: c.status, source: c.source,
  voidReason: c.voidReason, voidedAt: c.voidedAt,
  recordedByName: c.recordedBy?.fullName || null, voidedByName: c.voidedBy?.fullName || null,
})

const nairobi = (d) => new Date(d).toLocaleString("en-KE", { timeZone: "Africa/Nairobi", dateStyle: "medium", timeStyle: "short" })
const ksh = (n) => `KSh ${Number(n).toLocaleString("en-KE")}`

function duplicateError(existing) {
  const msg = existing.status === "VOIDED"
    ? `This M-Pesa code was already recorded and then voided${existing.voidReason ? ` (${existing.voidReason})` : ""}. Ask the primary administrator to restore it instead of entering it again.`
    : `This M-Pesa code was already recorded on ${nairobi(existing.recordedAt)} (${ksh(num(existing.amount))}). Duplicate codes are not allowed.`
  return new HttpError(409, msg, { code: "DUPLICATE_CODE" })
}

// POST /api/tally/contributions
exports.create = async (req, res) => {
  try {
    const b = req.body || {}
    const code = normalizeCode(b.transactionCode)
    if (!isValidCode(code)) throw new HttpError(400, "The M-Pesa code must be exactly 10 characters: capital letters and numbers only (for example UBC1X2Y3Z4).")

    const amount = parseAmount(b.amount)
    if (amount === null) throw new HttpError(400, "Enter a valid amount greater than 0 (up to 2 decimal places).")

    const category = b.category || "GENERAL"
    if (!CATEGORIES.includes(category)) throw new HttpError(400, "Invalid contribution category.")
    const department = b.department || "UNALLOCATED"
    if (!DEPARTMENTS.includes(department)) throw new HttpError(400, "Invalid department.")

    const contributorName = clean(b.contributorName).slice(0, 120) || null
    const contributorPhone = normPhone(b.contributorPhone) || null
    if (contributorPhone && !PHONE_RX.test(contributorPhone)) throw new HttpError(400, "The phone number is not valid.")
    const notes = clean(b.notes).slice(0, 500) || null

    // Date is automatic (now). Optional override for payments made earlier; never in the future.
    let transactionDate = new Date()
    if (b.transactionDate) {
      const raw = String(b.transactionDate)
      let d
      if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
        // date only: noon Nairobi time, so it lands on the right day and in the right week
        if (raw > dayKey(new Date())) throw new HttpError(400, "The payment date cannot be in the future.")
        d = new Date(`${raw}T12:00:00+03:00`)
        if (d.getTime() > Date.now()) d = new Date()
      } else d = new Date(raw)
      if (Number.isNaN(d.getTime())) throw new HttpError(400, "The payment date is not valid.")
      if (d.getTime() > Date.now() + 5 * 60 * 1000) throw new HttpError(400, "The payment date cannot be in the future.")
      transactionDate = d
    }

    const campaign = await getCampaign()

    const dup = await prisma.tallyContribution.findUnique({ where: { transactionCode: code } })
    if (dup) throw duplicateError(dup)

    let created
    try {
      created = await prisma.tallyContribution.create({
        data: {
          campaignId: campaign.id, transactionCode: code, amount, transactionDate, category, department,
          contributorName, contributorPhone, isAnonymous: !!b.isAnonymous, notes,
          status: "VERIFIED", source: "MANUAL", recordedById: req.user.id,
        },
        include: INCLUDE,
      })
    } catch (e) {
      // Race: two admins saving the same code at once. The unique constraint decides.
      if (e.code === "P2002") {
        const again = await prisma.tallyContribution.findUnique({ where: { transactionCode: code } })
        if (again) throw duplicateError(again)
      }
      throw e
    }

    await audit(req.user.id, "CREATE_CONTRIBUTION", "Contribution", created.id, `${code} ${ksh(amount)} (${category}/${department})`, req.ip)
    await invalidateLedgerCaches()
    res.status(201).json({ message: `Recorded ${ksh(amount)}`, contribution: present(created) })
  } catch (e) { fail(res, e, "createContribution") }
}

// GET /api/tally/contributions/check-code/:code   (live duplicate check while typing)
exports.checkCode = async (req, res) => {
  try {
    const code = normalizeCode(req.params.code)
    if (!isValidCode(code)) return res.json({ valid: false })
    const e = await prisma.tallyContribution.findUnique({ where: { transactionCode: code }, select: { status: true, amount: true, recordedAt: true } })
    res.json({ valid: true, exists: !!e, status: e?.status, amount: e ? num(e.amount) : undefined, recordedAt: e?.recordedAt })
  } catch (e) { fail(res, e, "checkCode") }
}

// GET /api/tally/contributions
exports.list = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1)
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20))
    const q = clean(req.query.q)
    const where = {}

    if (["VERIFIED", "VOIDED"].includes(req.query.status)) where.status = req.query.status
    if (DEPARTMENTS.includes(req.query.department)) where.department = req.query.department
    if (CATEGORIES.includes(req.query.category)) where.category = req.query.category
    if (q) where.OR = [
      { transactionCode: { contains: q.toUpperCase() } },
      { contributorName: { contains: q, mode: "insensitive" } },
      { contributorPhone: { contains: q } },
    ]
    const dateRx = /^\d{4}-\d{2}-\d{2}$/
    if (dateRx.test(req.query.from || "") || dateRx.test(req.query.to || "")) {
      where.transactionDate = {}
      if (dateRx.test(req.query.from || "")) where.transactionDate.gte = new Date(`${req.query.from}T00:00:00+03:00`)
      if (dateRx.test(req.query.to || "")) where.transactionDate.lte = new Date(`${req.query.to}T23:59:59.999+03:00`)
    }

    const [items, total, agg] = await Promise.all([
      prisma.tallyContribution.findMany({
        where, include: INCLUDE, orderBy: [{ transactionDate: "desc" }, { recordedAt: "desc" }], skip: (page - 1) * limit, take: limit,
      }),
      prisma.tallyContribution.count({ where }),
      where.status === "VOIDED" ? Promise.resolve({ _sum: { amount: 0 } })
        : prisma.tallyContribution.aggregate({ _sum: { amount: true }, where: { ...where, status: "VERIFIED" } }),
    ])

    res.json({ items: items.map(present), total, page, pages: Math.max(1, Math.ceil(total / limit)), filteredTotal: num(agg._sum.amount) })
  } catch (e) { fail(res, e, "listContributions") }
}

// PATCH /api/tally/contributions/:id   (descriptive fields only; code and amount are immutable)
exports.update = async (req, res) => {
  try {
    const c = await prisma.tallyContribution.findUnique({ where: { id: req.params.id } })
    if (!c) throw new HttpError(404, "Contribution not found.")
    if (c.status === "VOIDED") throw new HttpError(409, "Voided contributions cannot be edited.")

    const b = req.body || {}
    const data = {}
    if (b.contributorName !== undefined) data.contributorName = clean(b.contributorName).slice(0, 120) || null
    if (b.contributorPhone !== undefined) {
      const p = normPhone(b.contributorPhone) || null
      if (p && !PHONE_RX.test(p)) throw new HttpError(400, "The phone number is not valid.")
      data.contributorPhone = p
    }
    if (b.department !== undefined) {
      if (!DEPARTMENTS.includes(b.department)) throw new HttpError(400, "Invalid department.")
      data.department = b.department
    }
    if (b.category !== undefined) {
      if (!CATEGORIES.includes(b.category)) throw new HttpError(400, "Invalid contribution category.")
      data.category = b.category
    }
    if (b.isAnonymous !== undefined) data.isAnonymous = !!b.isAnonymous
    if (b.notes !== undefined) data.notes = clean(b.notes).slice(0, 500) || null
    if (!Object.keys(data).length) throw new HttpError(400, "Nothing to update.")

    const changed = Object.keys(data).filter((k) => String(data[k] ?? "") !== String(c[k] ?? ""))
    const updated = await prisma.tallyContribution.update({ where: { id: c.id }, data, include: INCLUDE })
    await audit(req.user.id, "UPDATE_CONTRIBUTION", "Contribution", c.id, `${c.transactionCode}: ${changed.join(", ") || "no change"}`, req.ip)
    await invalidateLedgerCaches()
    res.json({ message: "Contribution updated", contribution: present(updated) })
  } catch (e) { fail(res, e, "updateContribution") }
}

// POST /api/tally/contributions/:id/void
exports.voidContribution = async (req, res) => {
  try {
    const reason = clean(req.body?.reason)
    if (reason.length < 5) throw new HttpError(400, "Please give a reason (at least 5 characters).")
    const c = await prisma.tallyContribution.findUnique({ where: { id: req.params.id } })
    if (!c) throw new HttpError(404, "Contribution not found.")
    if (c.status === "VOIDED") throw new HttpError(400, "This contribution is already voided.")

    const updated = await prisma.tallyContribution.update({
      where: { id: c.id },
      data: { status: "VOIDED", voidReason: reason.slice(0, 300), voidedAt: new Date(), voidedById: req.user.id },
      include: INCLUDE,
    })
    await audit(req.user.id, "VOID_CONTRIBUTION", "Contribution", c.id, `${c.transactionCode} ${ksh(num(c.amount))}: ${reason}`, req.ip)
    await invalidateLedgerCaches()
    res.json({ message: "Contribution voided. It no longer counts toward the tally.", contribution: present(updated) })
  } catch (e) { fail(res, e, "voidContribution") }
}

// POST /api/tally/contributions/:id/restore   (primary admin only)
exports.restore = async (req, res) => {
  try {
    const c = await prisma.tallyContribution.findUnique({ where: { id: req.params.id } })
    if (!c) throw new HttpError(404, "Contribution not found.")
    if (c.status !== "VOIDED") throw new HttpError(400, "This contribution is not voided.")

    const { updated, trimmed } = await prisma.$transaction(async (tx) => {
      // Same lock order as sponsorship allocation (payment first, then portions) so the two can never deadlock
      await tx.$queryRaw`SELECT "id" FROM "tally"."tally_contributions" WHERE "id" = ${c.id} FOR UPDATE`
      const allocs = await tx.tallySponsorshipAllocation.findMany({ where: { contributionId: c.id }, include: { unit: true } })
      const trimmed = []
      for (const a of allocs) {
        await tx.$queryRaw`SELECT "id" FROM "tally"."tally_sponsorship_units" WHERE "id" = ${a.unitId} FOR UPDATE`
        // This contribution is still VOIDED here, so the aggregate excludes it
        const agg = await tx.tallySponsorshipAllocation.aggregate({ where: { unitId: a.unitId, contribution: { status: "VERIFIED" } }, _sum: { amount: true } })
        const room = Math.max(0, num(a.unit.targetAmount) - num(agg._sum.amount))
        const had = num(a.amount)
        if (had > room + 0.005) {
          if (room <= 0.005) await tx.tallySponsorshipAllocation.delete({ where: { id: a.id } })
          else await tx.tallySponsorshipAllocation.update({ where: { id: a.id }, data: { amount: room } })
          trimmed.push({ number: a.unit.number, removed: had - (room <= 0.005 ? 0 : room) })
        }
      }
      const updated = await tx.tallyContribution.update({
        where: { id: c.id },
        data: { status: "VERIFIED", voidReason: null, voidedAt: null, voidedById: null },
        include: INCLUDE,
      })
      return { updated, trimmed }
    }, { maxWait: 10000, timeout: 20000 })

    const trimmedNote = trimmed.length
      ? ` Portion assignment reduced (${trimmed.map((t) => `Portion ${t.number}: ${ksh(t.removed)}`).join(", ")}) because those portions were already full. The money still counts toward the total.`
      : ""
    await audit(req.user.id, "RESTORE_CONTRIBUTION", "Contribution", c.id, `${c.transactionCode} ${ksh(num(c.amount))}${trimmedNote}`, req.ip)
    await invalidateLedgerCaches()
    res.json({ message: `Contribution restored and counted again.${trimmedNote}`, contribution: present(updated) })
  } catch (e) { fail(res, e, "restoreContribution") }
}