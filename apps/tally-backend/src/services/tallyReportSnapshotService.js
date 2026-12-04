// Weekly report figures (Monday-Sunday, Africa/Nairobi).
// Money is read ONLY from VERIFIED contributions; departments, portions and pledges are tags on those rows.
const prisma = require("../lib/prisma")
const cfg = require("../config/tallyConfig")
const { num, round1 } = require("../utils/tallyMoney")
const { weekStartKey, addDaysKey, dayKey } = require("../utils/tallyWeek")
const { getCampaign, contributorKey } = require("./tallyTotalsService")

const DEPT_LABELS = { MEN: "Men", WOMEN: "Women", CHILDREN: "Children", YOUTH: "Youth", UNALLOCATED: "Not specified" }
const pct = (a, b) => (b > 0 ? Math.min(100, round1((a / b) * 100)) : 0)

// "2026-12-06" style keys. The stored week-ending date is the Sunday at 00:00 UTC.
const weekEndingKey = (d) => addDaysKey(weekStartKey(d), 6)
const keyToDate = (key) => new Date(`${key}T00:00:00Z`)
const dateToKey = (d) => new Date(d).toISOString().slice(0, 10)
const isFutureWeek = (endKey) => addDaysKey(endKey, -6) > dayKey(new Date())
const rangeOf = (endKey) => {
  const startKey = addDaysKey(endKey, -6)
  return { startKey, from: new Date(`${startKey}T00:00:00+03:00`), to: new Date(`${endKey}T23:59:59.999+03:00`) }
}

async function computeWeek(endKey, { light = false } = {}) {
  const campaign = await getCampaign()
  const { startKey, from, to } = rangeOf(endKey)
  const target = num(campaign.targetAmount)
  const base = { campaignId: campaign.id, status: "VERIFIED" }
  const upTo = { ...base, transactionDate: { lte: to } }
  const inWeek = { ...base, transactionDate: { gte: from, lte: to } }

  const [cumAgg, beforeAgg, weekAgg, cumRows, deptCum, deptWeek] = await Promise.all([
    prisma.tallyContribution.aggregate({ _sum: { amount: true }, where: upTo }),
    prisma.tallyContribution.aggregate({ _sum: { amount: true }, where: { ...base, transactionDate: { lt: from } } }),
    prisma.tallyContribution.aggregate({ _sum: { amount: true }, _count: { _all: true }, where: inWeek }),
    prisma.tallyContribution.findMany({ where: upTo, select: { contributorPhone: true, contributorName: true, transactionCode: true } }),
    prisma.tallyContribution.groupBy({ by: ["department"], where: upTo, _sum: { amount: true } }),
    prisma.tallyContribution.groupBy({ by: ["department"], where: inWeek, _sum: { amount: true } }),
  ])

  const collected = num(cumAgg._sum.amount)
  const previousTotal = num(beforeAgg._sum.amount)
  const newTotal = num(weekAgg._sum.amount)
  const newCount = weekAgg._count._all

  const sumBy = (rows) => { const m = {}; rows.forEach((r) => { m[r.department] = num(r._sum.amount) }); return m }
  const cumBy = sumBy(deptCum)
  const weekBy = sumBy(deptWeek)

  const departments = Object.keys(cfg.DEPARTMENT_TARGETS).map((key) => {
    const t = cfg.DEPARTMENT_TARGETS[key]
    const raised = cumBy[key] || 0
    return { key, label: DEPT_LABELS[key], target: t, raised, percent: pct(raised, t), newThisWeek: weekBy[key] || 0 }
  })

  const levels = Array.from(new Set([campaign.milestonePercent, 50, 75, 100])).sort((a, b) => a - b)
  const milestones = levels.map((p) => {
    const amount = Math.round((target * p) / 100)
    return { percent: p, amount, reached: collected >= amount, achievedThisWeek: collected >= amount && previousTotal < amount }
  })

  const out = {
    campaignName: campaign.name, weekStart: startKey, weekEnding: endKey,
    target, collected, remaining: Math.max(0, target - collected), percent: pct(collected, target),
    milestonePercent: campaign.milestonePercent,
    milestoneDeadline: campaign.milestoneDeadline ? campaign.milestoneDeadline.toISOString() : null,
    contributorCount: new Set(cumRows.map(contributorKey)).size,
    previousTotal, newTotal, newCount, milestones, departments,
    unallocated: cumBy.UNALLOCATED || 0, unallocatedNew: weekBy.UNALLOCATED || 0,
  }
  if (light) return out

  const [units, allocs, weekRows, pledgeRows, pledgePaid] = await Promise.all([
    prisma.tallySponsorshipUnit.findMany({ where: { campaignId: campaign.id }, orderBy: { number: "asc" } }),
    prisma.tallySponsorshipAllocation.groupBy({ by: ["unitId"], where: { contribution: upTo }, _sum: { amount: true } }),
    prisma.tallyContribution.findMany({
      where: inWeek, orderBy: { transactionDate: "asc" },
      select: { transactionDate: true, contributorName: true, isAnonymous: true, department: true, amount: true },
    }),
    prisma.tallyPledge.findMany({ where: { createdAt: { lte: to }, status: { not: "CANCELLED" } }, select: { id: true, amount: true, department: true } }),
    prisma.tallyContribution.groupBy({ by: ["pledgeId"], where: { ...upTo, pledgeId: { not: null } }, _sum: { amount: true } }),
  ])

  const byUnit = {}
  allocs.forEach((a) => { byUnit[a.unitId] = num(a._sum.amount) })
  const portions = units.map((u) => {
    const t = num(u.targetAmount)
    const raised = Math.min(byUnit[u.id] || 0, t)
    return { number: u.number, screen: u.screen, target: t, raised, percent: pct(raised, t), adopted: t > 0 && raised >= t }
  })

  const paid = {}
  pledgePaid.forEach((p) => { paid[p.pledgeId] = num(p._sum.amount) })
  let pledged = 0, received = 0, fulfilled = 0
  const dep = {}
  pledgeRows.forEach((p) => {
    const amt = num(p.amount)
    const got = Math.min(paid[p.id] || 0, amt)
    pledged += amt; received += got
    if (got >= amt) fulfilled += 1
    const d = dep[p.department] || (dep[p.department] = { pledged: 0, received: 0 })
    d.pledged += amt; d.received += got
  })
  const pledges = {
    count: pledgeRows.length, fulfilled, pledged, received, outstanding: Math.max(0, pledged - received),
    byDepartment: Object.keys(dep).map((k) => ({ key: k, label: DEPT_LABELS[k] || k, pledged: dep[k].pledged, received: dep[k].received })),
  }

  const contributions = weekRows.map((r) => ({
    date: r.transactionDate.toISOString(),
    name: r.isAnonymous ? "Anonymous" : r.contributorName || "Not given",
    department: r.department, amount: num(r.amount),
  }))

  return { ...out, portions, portionsAdopted: portions.filter((p) => p.adopted).length, pledges, contributions }
}

async function buildSnapshot(endKey, { committeeMessage } = {}) {
  const figures = await computeWeek(endKey)
  let message = (committeeMessage || "").trim()
  if (!message) {
    const u = await prisma.tallyUpdate.findFirst({ where: { weekEnding: keyToDate(endKey), isPublished: true }, orderBy: { createdAt: "desc" } })
    if (u) message = u.message
  }
  return { version: 1, generatedAt: new Date().toISOString(), committeeMessage: message || null, ...figures }
}

// Aggregates only, with a 60-second in-memory cache for the public page.
const cache = new Map()
async function publicWeekFigures(endKey) {
  const hit = cache.get(endKey)
  if (hit && Date.now() - hit.at < 60000) return hit.value
  const f = await computeWeek(endKey, { light: true })
  const value = {
    collected: f.collected, percent: f.percent, newTotal: f.newTotal, newCount: f.newCount,
    departments: f.departments.map((d) => ({ label: d.label, percent: d.percent, newThisWeek: d.newThisWeek })),
    milestonesAchieved: f.milestones.filter((m) => m.achievedThisWeek).map((m) => m.percent),
  }
  cache.set(endKey, { at: Date.now(), value })
  return value
}

module.exports = { weekEndingKey, keyToDate, dateToKey, isFutureWeek, computeWeek, buildSnapshot, publicWeekFigures }