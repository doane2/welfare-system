// Tally Verification: public payment-detail submissions awaiting admin matching.
// A submission NEVER changes the tally. Only a verified contribution in the register does.
const prisma = require("../lib/prisma")
const { HttpError, fail } = require("../lib/tallyHttp")
const { clean, normPhone, normalizeCode, isValidCode, EMAIL_RX, PHONE_RX } = require("../lib/tallyValidators")
const { parseAmount, num } = require("../utils/tallyMoney")
const { audit } = require("../services/tallyAuditService")

const STATUSES = ["PENDING", "MATCHED", "REJECTED"]
const CLAIM_CATEGORIES = ["MEN", "WOMEN", "CHILDREN", "YOUTH", "GENERAL", "ADOPT_SECTION", "ADOPT_SCREEN", "FIFTY_PERSON_CHALLENGE", "HUNDRED_PERSON_CHALLENGE", "INDIVIDUAL_GROUP"]
const ksh = (n) => `KSh ${Number(n).toLocaleString("en-KE")}`

const present = (r, rec) => ({
  id: r.id, contributorName: r.contributorName, transactionCode: r.transactionCode, amount: num(r.amount), category: r.category,
  contact: r.contact, status: r.status, rejectReason: r.rejectReason, createdAt: r.createdAt, reviewedAt: r.reviewedAt,
  matchedContributionId: r.matchedContributionId,
  recorded: rec ? {
    id: rec.id, amount: num(rec.amount), status: rec.status, department: rec.department, contributorName: rec.contributorName,
    amountMatches: Math.abs(num(rec.amount) - num(r.amount)) < 0.005,
  } : null,
})

// POST /api/tally/public/verification
exports.submit = async (req, res) => {
  try {
    const b = req.body || {}
    if (clean(b.website)) return res.status(201).json({ message: "Thank you. Your payment details have been received." }) // honeypot

    const code = normalizeCode(b.transactionCode)
    if (!isValidCode(code)) throw new HttpError(400, "The M-Pesa code must be exactly 10 characters: capital letters and numbers only.")
    const amount = parseAmount(b.amount)
    if (amount === null) throw new HttpError(400, "Enter a valid amount greater than 0.")

    const contributorName = clean(b.contributorName).slice(0, 120) || null
    let contact = clean(b.contact).slice(0, 120) || null
    if (contact) {
      if (contact.includes("@")) { if (!EMAIL_RX.test(contact)) throw new HttpError(400, "The email address is not valid.") }
      else { contact = normPhone(contact); if (!PHONE_RX.test(contact)) throw new HttpError(400, "The phone number is not valid.") }
    }
    const category = clean(b.category).toUpperCase() || null
    if (category && !CLAIM_CATEGORIES.includes(category)) throw new HttpError(400, "Invalid category.")

    const recorded = await prisma.tallyContribution.findUnique({ where: { transactionCode: code }, select: { status: true } })
    if (recorded && recorded.status === "VERIFIED")
      return res.json({ message: "Thank you! This payment is already recorded in the church register.", alreadyRecorded: true })

    const pending = await prisma.tallyVerificationRequest.findFirst({ where: { transactionCode: code, status: "PENDING" } })
    if (pending) return res.json({ message: "We already have these payment details. Our treasury team will verify them shortly.", duplicate: true })

    const r = await prisma.tallyVerificationRequest.create({ data: { contributorName, transactionCode: code, amount, category, contact } })
    audit(null, "PUBLIC_PAYMENT_CLAIM", "VerificationRequest", r.id, `${code} ${ksh(amount)}`, req.ip)
    res.status(201).json({ message: "Thank you. Your payment details were received. Your gift appears on the tally once our treasury team verifies it against the M-Pesa records." })
  } catch (e) { fail(res, e, "submitPaymentClaim") }
}

// GET /api/tally/verification?status=PENDING|MATCHED|REJECTED|ALL&q=
exports.list = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1)
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20))
    const q = clean(req.query.q)
    const where = {}
    if (STATUSES.includes(req.query.status)) where.status = req.query.status
    if (q) where.OR = [
      { transactionCode: { contains: q.toUpperCase() } },
      { contributorName: { contains: q, mode: "insensitive" } },
      { contact: { contains: q, mode: "insensitive" } },
    ]
    const [items, total, pending] = await Promise.all([
      prisma.tallyVerificationRequest.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * limit, take: limit }),
      prisma.tallyVerificationRequest.count({ where }),
      prisma.tallyVerificationRequest.count({ where: { status: "PENDING" } }),
    ])
    const codes = items.map((i) => i.transactionCode)
    const recs = codes.length
      ? await prisma.tallyContribution.findMany({ where: { transactionCode: { in: codes } }, select: { id: true, transactionCode: true, amount: true, status: true, department: true, contributorName: true } })
      : []
    const byCode = {}
    recs.forEach((r) => { byCode[r.transactionCode] = r })
    res.json({ items: items.map((i) => present(i, byCode[i.transactionCode])), total, page, pages: Math.max(1, Math.ceil(total / limit)), pendingCount: pending })
  } catch (e) { fail(res, e, "listVerification") }
}

// POST /api/tally/verification/:id/match   { acceptAmountMismatch? }
// Links the claim to the register entry with the same M-Pesa code. Money is not touched.
exports.match = async (req, res) => {
  try {
    const r = await prisma.tallyVerificationRequest.findUnique({ where: { id: req.params.id } })
    if (!r) throw new HttpError(404, "Submission not found.")
    if (r.status === "MATCHED") throw new HttpError(409, "This submission is already matched.")

    const c = await prisma.tallyContribution.findUnique({ where: { transactionCode: r.transactionCode } })
    if (!c) throw new HttpError(404, "This payment is not in the register yet. Record it first, then match.", { code: "NOT_RECORDED" })
    if (c.status === "VOIDED") throw new HttpError(409, "The register entry for this code was voided. Ask the primary administrator to restore it first.", { code: "VOIDED" })
    if (Math.abs(num(c.amount) - num(r.amount)) >= 0.005 && !req.body?.acceptAmountMismatch)
      throw new HttpError(409, `The register shows ${ksh(num(c.amount))} but the contributor submitted ${ksh(num(r.amount))}.`, { code: "AMOUNT_MISMATCH" })

    const updated = await prisma.tallyVerificationRequest.update({
      where: { id: r.id },
      data: { status: "MATCHED", matchedContributionId: c.id, reviewedById: req.user.id, reviewedAt: new Date(), rejectReason: null },
    })
    await audit(req.user.id, "MATCH_PAYMENT_CLAIM", "VerificationRequest", r.id, `${r.transactionCode} -> contribution ${c.id}`, req.ip)
    res.json({ message: "Matched to the register entry.", request: present(updated, c) })
  } catch (e) { fail(res, e, "matchVerification") }
}

// POST /api/tally/verification/:id/reject   { reason }
exports.reject = async (req, res) => {
  try {
    const reason = clean(req.body?.reason)
    if (reason.length < 3) throw new HttpError(400, "Please give a short reason.")
    const r = await prisma.tallyVerificationRequest.findUnique({ where: { id: req.params.id } })
    if (!r) throw new HttpError(404, "Submission not found.")
    if (r.status === "MATCHED") throw new HttpError(409, "A matched submission cannot be rejected.")
    const updated = await prisma.tallyVerificationRequest.update({
      where: { id: r.id }, data: { status: "REJECTED", rejectReason: reason.slice(0, 300), reviewedById: req.user.id, reviewedAt: new Date() },
    })
    await audit(req.user.id, "REJECT_PAYMENT_CLAIM", "VerificationRequest", r.id, `${r.transactionCode}: ${reason}`, req.ip)
    res.json({ message: "Submission rejected.", request: present(updated, null) })
  } catch (e) { fail(res, e, "rejectVerification") }
}

// POST /api/tally/verification/auto-match
// Matches every pending claim whose M-Pesa code is in the register with the SAME amount. Money is not touched.
exports.autoMatch = async (req, res) => {
  try {
    const pending = await prisma.tallyVerificationRequest.findMany({ where: { status: "PENDING" }, orderBy: { createdAt: "asc" }, take: 1000 })
    if (!pending.length) return res.json({ message: "There are no pending submissions.", matched: 0, skipped: 0 })
    const recs = await prisma.tallyContribution.findMany({
      where: { transactionCode: { in: pending.map((p) => p.transactionCode) }, status: "VERIFIED" },
      select: { id: true, transactionCode: true, amount: true },
    })
    const byCode = new Map(recs.map((r) => [r.transactionCode, r]))
    const todo = pending.filter((p) => { const c = byCode.get(p.transactionCode); return c && Math.abs(num(c.amount) - num(p.amount)) < 0.005 })
    let matched = 0
    for (let i = 0; i < todo.length; i += 25) {
      const results = await Promise.all(todo.slice(i, i + 25).map((p) =>
        prisma.tallyVerificationRequest.updateMany({
          where: { id: p.id, status: "PENDING" },
          data: { status: "MATCHED", matchedContributionId: byCode.get(p.transactionCode).id, reviewedById: req.user.id, reviewedAt: new Date(), rejectReason: null },
        })))
      matched += results.reduce((s, r) => s + r.count, 0)
    }
    await audit(req.user.id, "AUTO_MATCH_PAYMENT_CLAIMS", "VerificationRequest", null, `${matched} matched, ${pending.length - matched} left pending`, req.ip)
    res.json({ message: matched ? `${matched} submission(s) matched to the register.` : "No pending submission matches a register entry yet.", matched, skipped: pending.length - matched })
  } catch (e) { fail(res, e, "autoMatchVerification") }
}

// POST /api/tally/verification/bulk-reject   { reason, ids? }  or  { reason, olderThanDays }
// With olderThanDays, only claims whose code is NOT in the register are rejected.
exports.bulkReject = async (req, res) => {
  try {
    const reason = clean(req.body?.reason)
    if (reason.length < 3) throw new HttpError(400, "Please give a short reason.")
    let ids = Array.isArray(req.body?.ids) ? [...new Set(req.body.ids.filter((x) => typeof x === "string"))].slice(0, 500) : []
    if (!ids.length) {
      const days = parseInt(req.body?.olderThanDays)
      if (!(days >= 3)) throw new HttpError(400, "Select submissions, or clear unrecorded submissions that are at least 3 days old.")
      const cutoff = new Date(Date.now() - days * 86400000)
      const pending = await prisma.tallyVerificationRequest.findMany({
        where: { status: "PENDING", createdAt: { lt: cutoff } }, select: { id: true, transactionCode: true }, take: 1000,
      })
      const recorded = pending.length
        ? await prisma.tallyContribution.findMany({ where: { transactionCode: { in: pending.map((p) => p.transactionCode) } }, select: { transactionCode: true } })
        : []
      const have = new Set(recorded.map((r) => r.transactionCode))
      ids = pending.filter((p) => !have.has(p.transactionCode)).map((p) => p.id)
      if (!ids.length) return res.json({ message: "Nothing to clear.", rejected: 0 })
    }
    const r = await prisma.tallyVerificationRequest.updateMany({
      where: { id: { in: ids }, status: "PENDING" },
      data: { status: "REJECTED", rejectReason: reason.slice(0, 300), reviewedById: req.user.id, reviewedAt: new Date() },
    })
    await audit(req.user.id, "BULK_REJECT_PAYMENT_CLAIMS", "VerificationRequest", null, `${r.count} rejected: ${reason}`, req.ip)
    res.json({ message: `${r.count} submission(s) rejected.`, rejected: r.count })
  } catch (e) { fail(res, e, "bulkRejectVerification") }
}

// POST /api/tally/verification/:id/reopen
exports.reopen = async (req, res) => {
  try {
    const r = await prisma.tallyVerificationRequest.findUnique({ where: { id: req.params.id } })
    if (!r) throw new HttpError(404, "Submission not found.")
    if (r.status !== "REJECTED") throw new HttpError(400, "Only rejected submissions can be reopened.")
    const updated = await prisma.tallyVerificationRequest.update({
      where: { id: r.id }, data: { status: "PENDING", rejectReason: null, reviewedById: null, reviewedAt: null },
    })
    await audit(req.user.id, "REOPEN_PAYMENT_CLAIM", "VerificationRequest", r.id, r.transactionCode, req.ip)
    res.json({ message: "Submission reopened.", request: present(updated, null) })
  } catch (e) { fail(res, e, "reopenVerification") }
}