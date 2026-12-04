// Sponsorship portions are splits of VERIFIED contributions. Money is never added twice.
const prisma = require("../lib/prisma")
const { HttpError, fail } = require("../lib/tallyHttp")
const { clean } = require("../lib/tallyValidators")
const { parseAmount, num, round1 } = require("../utils/tallyMoney")
const { audit } = require("../services/tallyAuditService")
const { getCampaign } = require("../services/tallyTotalsService")
const { invalidateLedgerCaches } = require("../lib/tallyRedis")

const EPS = 0.005
const ksh = (n) => `KSh ${Number(n).toLocaleString("en-KE")}`

const presentUnit = (u) => {
  const target = num(u.targetAmount)
  const allocations = (u.allocations || []).map((a) => ({
    id: a.id, amount: num(a.amount), createdAt: a.createdAt, contributionId: a.contributionId,
    transactionCode: a.contribution.transactionCode, contributorName: a.contribution.contributorName, isAnonymous: a.contribution.isAnonymous,
  }))
  const raised = allocations.reduce((s, a) => s + a.amount, 0)
  return {
    id: u.id, number: u.number, screen: u.screen, label: u.label, target, raised,
    remaining: Math.max(0, target - raised), percent: target > 0 ? Math.min(100, round1((raised / target) * 100)) : 0,
    adopted: target > 0 && raised >= target - EPS, sponsorName: u.sponsorName, isAnonymous: u.isAnonymous, allocations,
  }
}

// GET /api/tally/sponsorship/units
exports.units = async (req, res) => {
  try {
    const campaign = await getCampaign()
    const units = await prisma.tallySponsorshipUnit.findMany({
      where: { campaignId: campaign.id }, orderBy: { number: "asc" },
      include: {
        allocations: {
          where: { contribution: { status: "VERIFIED" } }, orderBy: { createdAt: "asc" },
          include: { contribution: { select: { transactionCode: true, contributorName: true, isAnonymous: true } } },
        },
      },
    })
    const list = units.map(presentUnit)
    res.json({ units: list, adopted: list.filter((u) => u.adopted).length })
  } catch (e) { fail(res, e, "sponsorshipUnits") }
}

// GET /api/tally/sponsorship/available?q=   (counted payments with money not yet assigned to a portion)
exports.available = async (req, res) => {
  try {
    const q = clean(req.query.q)
    const where = { status: "VERIFIED" }
    if (q) where.OR = [
      { transactionCode: { contains: q.toUpperCase() } },
      { contributorName: { contains: q, mode: "insensitive" } },
      { contributorPhone: { contains: q } },
    ]
    const rows = await prisma.tallyContribution.findMany({
      where, orderBy: [{ transactionDate: "desc" }, { recordedAt: "desc" }], take: 300,
      select: { id: true, transactionCode: true, amount: true, contributorName: true, transactionDate: true, allocations: { select: { amount: true } } },
    })
    const items = rows
      .map((r) => {
        const allocated = r.allocations.reduce((s, a) => s + num(a.amount), 0)
        return { id: r.id, transactionCode: r.transactionCode, contributorName: r.contributorName, transactionDate: r.transactionDate, amount: num(r.amount), allocated, free: num(r.amount) - allocated }
      })
      .filter((r) => r.free > EPS)
      .slice(0, 40)
    res.json({ items })
  } catch (e) { fail(res, e, "sponsorshipAvailable") }
}

// POST /api/tally/sponsorship/allocate   { contributionId, unitId, amount }
exports.allocate = async (req, res) => {
  try {
    const b = req.body || {}
    const amount = parseAmount(b.amount)
    if (amount === null) throw new HttpError(400, "Enter a valid amount greater than 0.")
    if (typeof b.contributionId !== "string" || typeof b.unitId !== "string") throw new HttpError(400, "Choose a payment and a portion.")

    const out = await prisma.$transaction(async (tx) => {
      // Serialise concurrent allocations on the same payment / portion (schema-qualified: raw SQL is not auto-qualified)
      await tx.$queryRaw`SELECT "id" FROM "tally"."tally_contributions" WHERE "id" = ${b.contributionId} FOR UPDATE`
      await tx.$queryRaw`SELECT "id" FROM "tally"."tally_sponsorship_units" WHERE "id" = ${b.unitId} FOR UPDATE`
      const c = await tx.tallyContribution.findUnique({ where: { id: b.contributionId }, include: { allocations: true } })
      if (!c) throw new HttpError(404, "Contribution not found.")
      if (c.status !== "VERIFIED") throw new HttpError(409, "Only counted contributions can be assigned to a portion.")
      const u = await tx.tallySponsorshipUnit.findUnique({ where: { id: b.unitId } })
      if (!u) throw new HttpError(404, "Portion not found.")

      const free = num(c.amount) - c.allocations.reduce((s, a) => s + num(a.amount), 0)
      if (amount > free + EPS) throw new HttpError(400, `Only ${ksh(Math.max(0, free))} of this payment is still unassigned.`)

      const agg = await tx.tallySponsorshipAllocation.aggregate({ where: { unitId: u.id, contribution: { status: "VERIFIED" } }, _sum: { amount: true } })
      const remaining = num(u.targetAmount) - num(agg._sum.amount)
      if (amount > remaining + EPS) throw new HttpError(400, `Portion ${u.number} needs only ${ksh(Math.max(0, remaining))} more. Any extra stays in general funds.`)

      const existing = c.allocations.find((a) => a.unitId === u.id)
      if (existing) await tx.tallySponsorshipAllocation.update({ where: { id: existing.id }, data: { amount: { increment: amount } } })
      else await tx.tallySponsorshipAllocation.create({ data: { contributionId: c.id, unitId: u.id, amount } })
      return { code: c.transactionCode, number: u.number }
    })

    await audit(req.user.id, "UPDATE_CONTRIBUTION", "SponsorshipAllocation", null, `${out.code}: ${ksh(amount)} -> Portion ${out.number}`, req.ip)
    await invalidateLedgerCaches()
    res.status(201).json({ message: `${ksh(amount)} assigned to Portion ${out.number}.` })
  } catch (e) { fail(res, e, "allocateSponsorship") }
}

// DELETE /api/tally/sponsorship/allocations/:id
exports.removeAllocation = async (req, res) => {
  try {
    const a = await prisma.tallySponsorshipAllocation.findUnique({ where: { id: req.params.id }, include: { unit: true, contribution: { select: { transactionCode: true } } } })
    if (!a) throw new HttpError(404, "Allocation not found.")
    await prisma.tallySponsorshipAllocation.delete({ where: { id: a.id } })
    await audit(req.user.id, "UPDATE_CONTRIBUTION", "SponsorshipAllocation", a.id, `${a.contribution.transactionCode}: removed ${ksh(num(a.amount))} from Portion ${a.unit.number}`, req.ip)
    await invalidateLedgerCaches()
    res.json({ message: "Allocation removed. The money still counts toward the total." })
  } catch (e) { fail(res, e, "removeAllocation") }
}

// PATCH /api/tally/sponsorship/units/:id   { sponsorName, isAnonymous }
exports.updateUnit = async (req, res) => {
  try {
    const u = await prisma.tallySponsorshipUnit.findUnique({ where: { id: req.params.id } })
    if (!u) throw new HttpError(404, "Portion not found.")
    const b = req.body || {}
    const data = {}
    if (b.sponsorName !== undefined) data.sponsorName = clean(b.sponsorName).slice(0, 120) || null
    if (b.isAnonymous !== undefined) data.isAnonymous = !!b.isAnonymous
    if (!Object.keys(data).length) throw new HttpError(400, "Nothing to update.")
    await prisma.tallySponsorshipUnit.update({ where: { id: u.id }, data })
    await audit(req.user.id, "UPDATE_SPONSORSHIP_UNIT", "SponsorshipUnit", u.id, `Portion ${u.number} sponsor details updated`, req.ip)
    res.json({ message: "Sponsor details saved." })
  } catch (e) { fail(res, e, "updateUnit") }
}