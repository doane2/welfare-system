// Departments are TAGS on verified contributions. Assigning never creates or moves money.
const prisma = require("../lib/prisma")
const cfg = require("../config/tallyConfig")
const { HttpError, fail } = require("../lib/tallyHttp")
const { num, round1 } = require("../utils/tallyMoney")
const { audit } = require("../services/tallyAuditService")
const { getCampaign } = require("../services/tallyTotalsService")
const { invalidateLedgerCaches } = require("../lib/tallyRedis")

const LABELS = { MEN: "Men", WOMEN: "Women", CHILDREN: "Children", YOUTH: "Youth", UNALLOCATED: "Not specified" }
const ASSIGNABLE = ["MEN", "WOMEN", "CHILDREN", "YOUTH", "UNALLOCATED"]
const ksh = (n) => `KSh ${Number(n).toLocaleString("en-KE")}`

// GET /api/tally/departments/summary
exports.summary = async (req, res) => {
  try {
    const campaign = await getCampaign()
    const groups = await prisma.tallyContribution.groupBy({
      by: ["department"], where: { campaignId: campaign.id, status: "VERIFIED" }, _sum: { amount: true }, _count: { _all: true },
    })
    const by = {}
    groups.forEach((g) => { by[g.department] = { amount: num(g._sum.amount), count: g._count._all } })
    const departments = Object.keys(cfg.DEPARTMENT_TARGETS).map((key) => {
      const target = cfg.DEPARTMENT_TARGETS[key]
      const raised = by[key]?.amount || 0
      return { key, label: LABELS[key], target, raised, count: by[key]?.count || 0, percent: target > 0 ? Math.min(100, round1((raised / target) * 100)) : 0 }
    })
    const total = groups.reduce((s, g) => s + num(g._sum.amount), 0)
    res.json({ departments, unallocated: by.UNALLOCATED || { amount: 0, count: 0 }, total })
  } catch (e) { fail(res, e, "departmentSummary") }
}

// GET /api/tally/departments/unallocated
exports.unallocated = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1)
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 25))
    const where = { status: "VERIFIED", department: "UNALLOCATED" }
    const [items, total] = await Promise.all([
      prisma.tallyContribution.findMany({
        where, orderBy: [{ transactionDate: "desc" }, { recordedAt: "desc" }], skip: (page - 1) * limit, take: limit,
        select: { id: true, transactionCode: true, amount: true, contributorName: true, isAnonymous: true, category: true, transactionDate: true },
      }),
      prisma.tallyContribution.count({ where }),
    ])
    res.json({ items: items.map((r) => ({ ...r, amount: num(r.amount) })), total, page, pages: Math.max(1, Math.ceil(total / limit)) })
  } catch (e) { fail(res, e, "listUnallocated") }
}

// POST /api/tally/departments/assign   { contributionIds: [], department }
exports.assign = async (req, res) => {
  try {
    const b = req.body || {}
    const ids = Array.isArray(b.contributionIds) ? [...new Set(b.contributionIds.filter((x) => typeof x === "string"))] : []
    if (!ids.length) throw new HttpError(400, "Select at least one contribution.")
    if (ids.length > 200) throw new HttpError(400, "Please assign at most 200 contributions at a time.")
    if (!ASSIGNABLE.includes(b.department)) throw new HttpError(400, "Invalid department.")

    const rows = await prisma.tallyContribution.findMany({
      where: { id: { in: ids }, status: "VERIFIED" }, select: { id: true, amount: true, department: true },
    })
    if (!rows.length) throw new HttpError(404, "No matching counted contributions were found.")
    const change = rows.filter((r) => r.department !== b.department)
    if (change.length) {
      await prisma.tallyContribution.updateMany({ where: { id: { in: change.map((r) => r.id) } }, data: { department: b.department } })
      const sum = change.reduce((s, r) => s + num(r.amount), 0)
      await audit(req.user.id, "UPDATE_CONTRIBUTION", "Contribution", null, `Bulk department: ${change.length} contribution(s), ${ksh(sum)} -> ${LABELS[b.department]}`, req.ip)
      await invalidateLedgerCaches()
    }
    res.json({ message: `${change.length} contribution(s) assigned to ${LABELS[b.department]}.`, updated: change.length })
  } catch (e) { fail(res, e, "assignDepartment") }
}