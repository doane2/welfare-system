// SINGLE source of truth for every aggregate figure.
// Money enters the tally ONLY through VERIFIED rows in tally_contributions.
// Departments / sponsorship / pledges are tags on those rows, never added on top.
const prisma = require("../lib/prisma")
const cfg = require("../config/tallyConfig")
const { num, round1 } = require("../utils/tallyMoney")

const LEDGER_ACTIONS = ["CREATE_CONTRIBUTION", "UPDATE_CONTRIBUTION", "VOID_CONTRIBUTION", "RESTORE_CONTRIBUTION", "IMPORT_COMMIT"]

async function getCampaign() {
  const c = await prisma.tallyCampaign.findUnique({ where: { slug: cfg.CAMPAIGN_SLUG } })
  if (!c) throw new Error("Campaign not found. Run: npm run db:seed --workspace=tally-backend")
  return c
}

// A contributor is counted once: by phone if known, else by name, else each payment counts as one person.
function contributorKey(r) {
  const phone = (r.contributorPhone || "").replace(/\D/g, "").slice(-9)
  if (phone) return `p:${phone}`
  const name = (r.contributorName || "").trim().toLowerCase()
  if (name) return `n:${name}`
  return `c:${r.transactionCode}`
}

async function computeTotals() {
  const campaign = await getCampaign()
  const where = { campaignId: campaign.id, status: "VERIFIED" }

  const [agg, rows, lastChange] = await Promise.all([
    prisma.tallyContribution.aggregate({ _sum: { amount: true }, _count: { _all: true }, where }),
    prisma.tallyContribution.findMany({ where, select: { contributorPhone: true, contributorName: true, transactionCode: true } }),
    prisma.tallyAuditLog.findFirst({ where: { action: { in: LEDGER_ACTIONS } }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
  ])

  const target = num(campaign.targetAmount)
  const collected = num(agg._sum.amount)
  const remaining = Math.max(0, target - collected)
  const milestoneAmount = Math.round((target * campaign.milestonePercent) / 100)

  return {
    campaignName: campaign.name,
    paybill: campaign.paybill,
    accountReference: campaign.accountReference,
    target,
    collected,
    remaining,
    percent: target > 0 ? Math.min(100, round1((collected / target) * 100)) : 0,
    overTarget: collected > target,
    contributionCount: agg._count._all,
    contributorCount: new Set(rows.map(contributorKey)).size,
    milestone: {
      percent: campaign.milestonePercent,
      amount: milestoneAmount,
      reached: collected >= milestoneAmount,
      remaining: Math.max(0, milestoneAmount - collected),
      deadline: campaign.milestoneDeadline,
    },
    lastUpdated: lastChange ? lastChange.createdAt : null,
  }
}

module.exports = { computeTotals, getCampaign, contributorKey }