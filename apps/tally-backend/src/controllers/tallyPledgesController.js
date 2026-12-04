// Pledges are promises. They NEVER add to the tally; only linked, counted payments show as "paid".
const prisma = require("../lib/prisma")
const { HttpError, fail } = require("../lib/tallyHttp")
const { clean, normPhone, PHONE_RX } = require("../lib/tallyValidators")
const { parseAmount, num, round1 } = require("../utils/tallyMoney")
const { audit } = require("../services/tallyAuditService")

const DEPARTMENTS = ["MEN", "WOMEN", "CHILDREN", "YOUTH", "UNALLOCATED"]
const EPS = 0.005
const ksh = (n) => `KSh ${Number(n).toLocaleString("en-KE")}`

async function paidMap(ids) {
  if (!ids.length) return {}
  const g = await prisma.tallyContribution.groupBy({ by: ["pledgeId"], where: { pledgeId: { in: ids }, status: "VERIFIED" }, _sum: { amount: true } })
  const m = {}
  g.forEach((x) => { m[x.pledgeId] = num(x._sum.amount) })
  return m
}

const effStatus = (p, paid) => {
  if (p.status === "CANCELLED") return "CANCELLED"
  if (paid >= num(p.amount) - EPS) return "FULFILLED"
  return paid > 0 ? "PARTIAL" : "OPEN"
}

const present = (p, paid) => {
  const amount = num(p.amount)
  const status = effStatus(p, paid)
  return {
    id: p.id, pledgerName: p.pledgerName, phone: p.phone, amount, department: p.department, dueDate: p.dueDate, notes: p.notes, createdAt: p.createdAt,
    paid, balance: Math.max(0, amount - paid), excess: Math.max(0, paid - amount),
    percent: amount > 0 ? Math.min(100, round1((paid / amount) * 100)) : 0,
    status, overdue: !!p.dueDate && new Date(p.dueDate).getTime() < Date.now() && (status === "OPEN" || status === "PARTIAL"),
  }
}

// Keep the stored status in step (display always recalculates anyway)
async function sync(id) {
  const p = await prisma.tallyPledge.findUnique({ where: { id } })
  if (!p || p.status === "CANCELLED") return
  const paid = (await paidMap([id]))[id] || 0
  const status = effStatus(p, paid)
  if (status !== p.status) await prisma.tallyPledge.update({ where: { id }, data: { status } })
}

function readBody(b, partial) {
  const data = {}
  if (!partial || b.pledgerName !== undefined) {
    const n = clean(b.pledgerName).slice(0, 120)
    if (n.length < 2) throw new HttpError(400, "Enter the pledger's name.")
    data.pledgerName = n
  }
  if (!partial || b.amount !== undefined) {
    const a = parseAmount(b.amount)
    if (a === null) throw new HttpError(400, "Enter a valid pledge amount greater than 0.")
    data.amount = a
  }
  if (!partial || b.phone !== undefined) {
    const p = normPhone(b.phone) || null
    if (p && !PHONE_RX.test(p)) throw new HttpError(400, "The phone number is not valid.")
    data.phone = p
  }
  if (!partial || b.department !== undefined) {
    const d = b.department || "UNALLOCATED"
    if (!DEPARTMENTS.includes(d)) throw new HttpError(400, "Invalid department.")
    data.department = d
  }
  if (!partial || b.dueDate !== undefined) {
    if (b.dueDate) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(b.dueDate)) throw new HttpError(400, "The due date is not valid.")
      data.dueDate = new Date(`${b.dueDate}T23:59:59+03:00`)
    } else data.dueDate = null
  }
  if (!partial || b.notes !== undefined) data.notes = clean(b.notes).slice(0, 500) || null
  return data
}

// GET /api/tally/pledges
exports.list = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1)
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20))
    const q = clean(req.query.q)
    const where = {}
    if (q) where.OR = [{ pledgerName: { contains: q, mode: "insensitive" } }, { phone: { contains: q } }]

    const all = await prisma.tallyPledge.findMany({ where, orderBy: { createdAt: "desc" } })
    const paid = await paidMap(all.map((p) => p.id))
    let rows = all.map((p) => present(p, paid[p.id] || 0))

    const live = rows.filter((r) => r.status !== "CANCELLED")
    const summary = {
      count: live.length,
      pledged: live.reduce((s, r) => s + r.amount, 0),
      received: live.reduce((s, r) => s + r.paid, 0),
      outstanding: live.reduce((s, r) => s + r.balance, 0),
      overdue: live.filter((r) => r.overdue).length,
    }

    const st = req.query.status
    if (st === "OVERDUE") rows = rows.filter((r) => r.overdue)
    else if (["OPEN", "PARTIAL", "FULFILLED", "CANCELLED"].includes(st)) rows = rows.filter((r) => r.status === st)

    const total = rows.length
    res.json({ items: rows.slice((page - 1) * limit, page * limit), total, page, pages: Math.max(1, Math.ceil(total / limit)), summary })
  } catch (e) { fail(res, e, "listPledges") }
}

// GET /api/tally/pledges/linkable?q=   (counted payments not yet linked to any pledge)
exports.linkable = async (req, res) => {
  try {
    const q = clean(req.query.q)
    const where = { status: "VERIFIED", pledgeId: null }
    if (q) where.OR = [
      { transactionCode: { contains: q.toUpperCase() } },
      { contributorName: { contains: q, mode: "insensitive" } },
      { contributorPhone: { contains: q } },
    ]
    const rows = await prisma.tallyContribution.findMany({
      where, orderBy: [{ transactionDate: "desc" }], take: 25,
      select: { id: true, transactionCode: true, amount: true, contributorName: true, contributorPhone: true, transactionDate: true },
    })
    res.json({ items: rows.map((r) => ({ ...r, amount: num(r.amount) })) })
  } catch (e) { fail(res, e, "linkablePayments") }
}

// POST /api/tally/pledges
exports.create = async (req, res) => {
  try {
    const data = readBody(req.body || {}, false)
    const p = await prisma.tallyPledge.create({ data: { ...data, createdById: req.user.id } })
    await audit(req.user.id, "CREATE_PLEDGE", "Pledge", p.id, `${p.pledgerName} pledged ${ksh(data.amount)}`, req.ip)
    res.status(201).json({ message: "Pledge recorded. It does not count toward the tally until payments are received.", pledge: present(p, 0) })
  } catch (e) { fail(res, e, "createPledge") }
}

// GET /api/tally/pledges/:id
exports.detail = async (req, res) => {
  try {
    const p = await prisma.tallyPledge.findUnique({ where: { id: req.params.id } })
    if (!p) throw new HttpError(404, "Pledge not found.")
    const pays = await prisma.tallyContribution.findMany({
      where: { pledgeId: p.id }, orderBy: { transactionDate: "desc" },
      select: { id: true, transactionCode: true, amount: true, transactionDate: true, status: true, contributorName: true },
    })
    const paid = pays.filter((x) => x.status === "VERIFIED").reduce((s, x) => s + num(x.amount), 0)
    res.json({ pledge: present(p, paid), payments: pays.map((x) => ({ ...x, amount: num(x.amount) })) })
  } catch (e) { fail(res, e, "pledgeDetail") }
}

// PATCH /api/tally/pledges/:id
exports.update = async (req, res) => {
  try {
    const p = await prisma.tallyPledge.findUnique({ where: { id: req.params.id } })
    if (!p) throw new HttpError(404, "Pledge not found.")
    const data = readBody(req.body || {}, true)
    if (!Object.keys(data).length) throw new HttpError(400, "Nothing to update.")
    if (data.amount !== undefined) {
      const paid = (await paidMap([p.id]))[p.id] || 0
      if (data.amount < paid - EPS) throw new HttpError(400, `This pledge already has ${ksh(paid)} paid, so it cannot be lowered below that.`)
    }
    await prisma.tallyPledge.update({ where: { id: p.id }, data })
    await sync(p.id)
    await audit(req.user.id, "UPDATE_PLEDGE", "Pledge", p.id, `${p.pledgerName}: ${Object.keys(data).join(", ")}`, req.ip)
    res.json({ message: "Pledge updated." })
  } catch (e) { fail(res, e, "updatePledge") }
}

// POST /api/tally/pledges/:id/cancel  and  /reopen
exports.cancel = async (req, res) => {
  try {
    const p = await prisma.tallyPledge.findUnique({ where: { id: req.params.id } })
    if (!p) throw new HttpError(404, "Pledge not found.")
    await prisma.tallyPledge.update({ where: { id: p.id }, data: { status: "CANCELLED" } })
    await audit(req.user.id, "CANCEL_PLEDGE", "Pledge", p.id, `${p.pledgerName} ${ksh(num(p.amount))}`, req.ip)
    res.json({ message: "Pledge cancelled. Linked payments still count toward the tally." })
  } catch (e) { fail(res, e, "cancelPledge") }
}
exports.reopen = async (req, res) => {
  try {
    const p = await prisma.tallyPledge.findUnique({ where: { id: req.params.id } })
    if (!p) throw new HttpError(404, "Pledge not found.")
    if (p.status !== "CANCELLED") throw new HttpError(400, "This pledge is not cancelled.")
    await prisma.tallyPledge.update({ where: { id: p.id }, data: { status: "OPEN" } })
    await sync(p.id)
    await audit(req.user.id, "REOPEN_PLEDGE", "Pledge", p.id, `${p.pledgerName}`, req.ip)
    res.json({ message: "Pledge reopened." })
  } catch (e) { fail(res, e, "reopenPledge") }
}

// POST /api/tally/pledges/:id/link   { contributionId }
exports.link = async (req, res) => {
  try {
    const p = await prisma.tallyPledge.findUnique({ where: { id: req.params.id } })
    if (!p) throw new HttpError(404, "Pledge not found.")
    if (p.status === "CANCELLED") throw new HttpError(409, "This pledge is cancelled. Reopen it first.")
    const c = await prisma.tallyContribution.findUnique({ where: { id: String(req.body?.contributionId || "") } })
    if (!c) throw new HttpError(404, "Contribution not found.")
    if (c.status !== "VERIFIED") throw new HttpError(409, "Only counted contributions can be linked.")
    if (c.pledgeId) throw new HttpError(409, "This payment is already linked to a pledge.")
    const claimed = await prisma.tallyContribution.updateMany({ where: { id: c.id, pledgeId: null, status: "VERIFIED" }, data: { pledgeId: p.id } })
    if (claimed.count === 0) throw new HttpError(409, "This payment was just linked to a pledge by someone else.")
    await sync(p.id)
    await audit(req.user.id, "UPDATE_PLEDGE", "Pledge", p.id, `Linked ${c.transactionCode} (${ksh(num(c.amount))}) to ${p.pledgerName}`, req.ip)
    res.json({ message: `${c.transactionCode} linked to ${p.pledgerName}'s pledge.` })
  } catch (e) { fail(res, e, "linkPledgePayment") }
}

// POST /api/tally/pledges/:id/unlink   { contributionId }
exports.unlink = async (req, res) => {
  try {
    const c = await prisma.tallyContribution.findUnique({ where: { id: String(req.body?.contributionId || "") } })
    if (!c || c.pledgeId !== req.params.id) throw new HttpError(404, "That payment is not linked to this pledge.")
    await prisma.tallyContribution.update({ where: { id: c.id }, data: { pledgeId: null } })
    await sync(req.params.id)
    await audit(req.user.id, "UPDATE_PLEDGE", "Pledge", req.params.id, `Unlinked ${c.transactionCode}`, req.ip)
    res.json({ message: "Payment unlinked. It still counts toward the tally." })
  } catch (e) { fail(res, e, "unlinkPledgePayment") }
}