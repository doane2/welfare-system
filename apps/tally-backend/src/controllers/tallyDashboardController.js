const prisma = require("../lib/prisma")
const cfg = require("../config/tallyConfig")
const { computeTotals, getCampaign } = require("../services/tallyTotalsService")
const { num, round1 } = require("../utils/tallyMoney")
const { dayKey, weekStartKey, addDaysKey, shortLabel } = require("../utils/tallyWeek")

const LABELS = { MEN: "Men", WOMEN: "Women", CHILDREN: "Children", YOUTH: "Youth", UNALLOCATED: "Not specified" }
const EPS = 0.005
const pct = (a, b) => (b > 0 ? Math.min(100, round1((a / b) * 100)) : 0)

// GET /api/tally/dashboard/overview   (admins only; always fresh, never cached)
exports.overview = async (req, res) => {
  try {
    const [totals, recent] = await Promise.all([
      computeTotals(),
      prisma.tallyContribution.findMany({
        where: { status: "VERIFIED" }, orderBy: { recordedAt: "desc" }, take: 8,
        select: { id: true, transactionCode: true, amount: true, contributorName: true, isAnonymous: true, category: true, department: true, transactionDate: true, recordedAt: true },
      }),
    ])
    res.json({ totals, recent: recent.map((r) => ({ ...r, amount: num(r.amount) })) })
  } catch (e) {
    console.error("overview error:", e.message)
    res.status(500).json({ message: "Something went wrong. Please try again." })
  }
}

// GET /api/tally/dashboard/charts   (admins only; every series comes from VERIFIED contributions)
exports.charts = async (req, res) => {
  try {
    const campaign = await getCampaign()
    const [rows, units, allocs, pledges, linked] = await Promise.all([
      prisma.tallyContribution.findMany({
        where: { campaignId: campaign.id, status: "VERIFIED" }, orderBy: { transactionDate: "asc" },
        select: { amount: true, transactionDate: true, department: true },
      }),
      prisma.tallySponsorshipUnit.findMany({ where: { campaignId: campaign.id }, orderBy: { number: "asc" } }),
      prisma.tallySponsorshipAllocation.groupBy({ by: ["unitId"], where: { contribution: { status: "VERIFIED" } }, _sum: { amount: true } }),
      prisma.tallyPledge.findMany({ where: { status: { not: "CANCELLED" } }, orderBy: { createdAt: "desc" } }),
      prisma.tallyContribution.groupBy({ by: ["pledgeId"], where: { status: "VERIFIED", pledgeId: { not: null } }, _sum: { amount: true } }),
    ])

    // Cumulative (by payment day) and weekly (Monday-Sunday)
    const dayMap = {}
    const weekMap = {}
    const deptSum = {}
    rows.forEach((r) => {
      const a = num(r.amount)
      const dk = dayKey(r.transactionDate)
      dayMap[dk] = (dayMap[dk] || 0) + a
      const wk = weekStartKey(r.transactionDate)
      weekMap[wk] = weekMap[wk] || { amount: 0, count: 0 }
      weekMap[wk].amount += a
      weekMap[wk].count += 1
      deptSum[r.department] = (deptSum[r.department] || 0) + a
    })

    let running = 0
    const cumulative = Object.keys(dayMap).sort().map((k) => {
      running += dayMap[k]
      return { date: k, label: shortLabel(k), amount: dayMap[k], total: running }
    })
    const today = dayKey(new Date())
    if (cumulative.length && cumulative[cumulative.length - 1].date !== today) {
      cumulative.push({ date: today, label: shortLabel(today), amount: 0, total: running })
    }

    const weekly = []
    const wkKeys = Object.keys(weekMap).sort()
    if (wkKeys.length) {
      const thisWeek = weekStartKey(new Date())
      let from = wkKeys[0]
      let cursor = thisWeek
      const list = []
      while (cursor >= from && list.length < 26) { list.unshift(cursor); cursor = addDaysKey(cursor, -7) }
      list.forEach((k) => weekly.push({ weekStart: k, weekEnd: addDaysKey(k, 6), label: shortLabel(k), amount: weekMap[k]?.amount || 0, count: weekMap[k]?.count || 0 }))
    }

    const total = rows.reduce((s, r) => s + num(r.amount), 0)

    // Departments (always adds up to the total because of the Unallocated slice)
    const departments = Object.keys(cfg.DEPARTMENT_TARGETS).map((key) => {
      const target = cfg.DEPARTMENT_TARGETS[key]
      const raised = deptSum[key] || 0
      return { key, label: LABELS[key], target, raised, percent: pct(raised, target) }
    })
    const unallocated = deptSum.UNALLOCATED || 0
    const shares = [...departments.map((d) => ({ key: d.key, label: d.label, value: d.raised })), { key: "UNALLOCATED", label: LABELS.UNALLOCATED, value: unallocated }]

    // Sponsorship portions
    const byUnit = {}
    allocs.forEach((a) => { byUnit[a.unitId] = num(a._sum.amount) })
    const portions = units.map((u) => {
      const target = num(u.targetAmount)
      const raised = Math.min(byUnit[u.id] || 0, target)
      return { number: u.number, screen: u.screen, target, raised, percent: pct(raised, target), adopted: target > 0 && raised >= target - EPS }
    })

    // Pledges (promises, kept separate from the tally)
    const paidBy = {}
    linked.forEach((g) => { paidBy[g.pledgeId] = num(g._sum.amount) })
    const pledgeRows = pledges.map((p) => {
      const amount = num(p.amount)
      const paid = paidBy[p.id] || 0
      return { id: p.id, pledgerName: p.pledgerName, department: p.department, amount, paid, balance: Math.max(0, amount - paid), percent: pct(paid, amount) }
    })
    const keys = [...Object.keys(cfg.DEPARTMENT_TARGETS), "UNALLOCATED"]
    const pledgesByDept = keys.map((key) => {
      const mine = pledgeRows.filter((p) => p.department === key)
      return { key, label: LABELS[key], pledged: mine.reduce((s, p) => s + p.amount, 0), received: mine.reduce((s, p) => s + p.paid, 0) }
    })
    const pledgeList = pledgeRows.filter((p) => p.balance > EPS).sort((a, b) => b.balance - a.balance).slice(0, 6)

    res.json({
      total, cumulative, weekly, departments, unallocated, shares, portions,
      portionsAdopted: portions.filter((p) => p.adopted).length,
      pledgesByDept, pledgeList,
      pledgeTotals: {
        pledged: pledgeRows.reduce((s, p) => s + p.amount, 0),
        received: pledgeRows.reduce((s, p) => s + p.paid, 0),
        count: pledgeRows.length,
        fulfilled: pledgeRows.filter((p) => p.balance <= EPS).length,
      },
    })
  } catch (e) {
    console.error("dashboard charts error:", e.message)
    res.status(500).json({ message: "Something went wrong. Please try again." })
  }
}