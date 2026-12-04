// PUBLIC endpoint: aggregate figures ONLY. No names, phones, codes or individual payments.
const prisma = require("../lib/prisma")
const cfg = require("../config/tallyConfig")
const { num, round1 } = require("../utils/tallyMoney")
const { computeTotals, getCampaign } = require("../services/tallyTotalsService")
const { KEYS, cacheGet, cacheSet } = require("../lib/tallyRedis")

const DEPT_LABELS = { MEN: "Men", WOMEN: "Women", CHILDREN: "Children", YOUTH: "Youth" }
const pct = (a, b) => (b > 0 ? Math.min(100, round1((a / b) * 100)) : 0)

const publicShape = (t) => ({
  campaignName: t.campaignName,
  target: t.target,
  collected: t.collected,
  remaining: t.remaining,
  percent: t.percent,
  overTarget: t.overTarget,
  contributorCount: t.contributorCount,
  milestone: t.milestone,
  lastUpdated: t.lastUpdated,
  paybill: t.paybill,
  accountReference: t.accountReference,
})

// Departments and sponsorship portions are TAGS on verified contributions, never extra money.
async function classification(campaignId) {
  const [groups, units, allocs] = await Promise.all([
    prisma.tallyContribution.groupBy({ by: ["department"], where: { campaignId, status: "VERIFIED" }, _sum: { amount: true } }),
    prisma.tallySponsorshipUnit.findMany({ where: { campaignId }, orderBy: { number: "asc" } }),
    prisma.tallySponsorshipAllocation.groupBy({ by: ["unitId"], where: { contribution: { status: "VERIFIED" } }, _sum: { amount: true } }),
  ])

  const sums = {}
  groups.forEach((g) => { sums[g.department] = num(g._sum.amount) })
  const departments = Object.keys(cfg.DEPARTMENT_TARGETS).map((key) => {
    const target = cfg.DEPARTMENT_TARGETS[key]
    const raised = sums[key] || 0
    return { key, label: DEPT_LABELS[key] || key, target, raised, percent: pct(raised, target) }
  })

  const byUnit = {}
  allocs.forEach((a) => { byUnit[a.unitId] = num(a._sum.amount) })
  const portions = units.map((u) => {
    const target = num(u.targetAmount)
    const raised = Math.min(byUnit[u.id] || 0, target)
    return { number: u.number, screen: u.screen, target, raised, percent: pct(raised, target), adopted: target > 0 && raised >= target }
  })

  return { departments, unallocated: sums.UNALLOCATED || 0, portions, portionsAdopted: portions.filter((p) => p.adopted).length }
}

// GET /api/tally/public/summary
exports.summary = async (req, res) => {
  try {
    let data = await cacheGet(KEYS.PUBLIC_SUMMARY)
    if (!data) {
      const [totals, campaign] = await Promise.all([computeTotals(), getCampaign()])
      data = { ...publicShape(totals), ...(await classification(campaign.id)) }
      await cacheSet(KEYS.PUBLIC_SUMMARY, data, 30)
    }
    res.set("Cache-Control", "public, max-age=15")
    res.json(data)
  } catch (e) {
    console.error("publicSummary error:", e.message)
    res.status(500).json({ message: "Figures are temporarily unavailable." })
  }
}