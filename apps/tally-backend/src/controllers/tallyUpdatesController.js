// Tally Updates: weekly mission updates shown on the public page.
const prisma = require("../lib/prisma")
const { HttpError, fail } = require("../lib/tallyHttp")
const { clean } = require("../lib/tallyValidators")
const { audit } = require("../services/tallyAuditService")
const { weekEndingKey, keyToDate, dateToKey, publicWeekFigures } = require("../services/tallyReportSnapshotService")

let publicCache = null // 30s in-memory cache of the public list, cleared on any create / edit / delete

const present = (u) => ({
  id: u.id, weekEnding: dateToKey(u.weekEnding), title: u.title, message: u.message, milestone: u.milestone,
  isPublished: u.isPublished, createdAt: u.createdAt, updatedAt: u.updatedAt,
})

function parse(b, partial) {
  const data = {}
  if (!partial || b.weekEnding !== undefined) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.weekEnding || "")) || Number.isNaN(new Date(`${b.weekEnding}T00:00:00Z`).getTime()))
      throw new HttpError(400, "Choose the week-ending date.")
    data.weekEnding = keyToDate(weekEndingKey(new Date(`${b.weekEnding}T00:00:00Z`)))
  }
  if (!partial || b.title !== undefined) {
    const title = clean(b.title).slice(0, 120)
    if (title.length < 3) throw new HttpError(400, "Please enter a title (at least 3 characters).")
    data.title = title
  }
  if (!partial || b.message !== undefined) {
    const message = clean(b.message).slice(0, 1500)
    if (message.length < 10) throw new HttpError(400, "Please write the update message (at least 10 characters).")
    data.message = message
  }
  if (b.milestone !== undefined) data.milestone = clean(b.milestone).slice(0, 200) || null
  if (b.isPublished !== undefined) data.isPublished = !!b.isPublished
  return data
}

// GET /api/tally/updates
exports.list = async (req, res) => {
  try {
    const items = await prisma.tallyUpdate.findMany({ orderBy: [{ weekEnding: "desc" }, { createdAt: "desc" }], take: 100 })
    res.json({ items: items.map(present), suggestedWeekEnding: weekEndingKey(new Date()) })
  } catch (e) { fail(res, e, "listUpdates") }
}

// POST /api/tally/updates
exports.create = async (req, res) => {
  try {
    const data = parse(req.body || {}, false)
    const u = await prisma.tallyUpdate.create({ data: { ...data, isPublished: !!req.body?.isPublished, createdById: req.user.id } })
    await audit(req.user.id, "CREATE_UPDATE", "Update", u.id, `${u.title} (${u.isPublished ? "published" : "draft"})`, req.ip)
    publicCache = null // inv-create
    res.status(201).json({ message: u.isPublished ? "Update published." : "Draft saved.", update: present(u) })
  } catch (e) { fail(res, e, "createUpdate") }
}

// PATCH /api/tally/updates/:id
exports.update = async (req, res) => {
  try {
    const existing = await prisma.tallyUpdate.findUnique({ where: { id: req.params.id } })
    if (!existing) throw new HttpError(404, "Update not found.")
    const data = parse(req.body || {}, true)
    if (!Object.keys(data).length) throw new HttpError(400, "Nothing to update.")
    const u = await prisma.tallyUpdate.update({ where: { id: existing.id }, data })
    await audit(req.user.id, "UPDATE_UPDATE", "Update", u.id, `${u.title} (${u.isPublished ? "published" : "draft"})`, req.ip)
    publicCache = null // inv-edit
    res.json({ message: "Update saved.", update: present(u) })
  } catch (e) { fail(res, e, "updateUpdate") }
}

// DELETE /api/tally/updates/:id
exports.remove = async (req, res) => {
  try {
    const existing = await prisma.tallyUpdate.findUnique({ where: { id: req.params.id } })
    if (!existing) throw new HttpError(404, "Update not found.")
    await prisma.tallyUpdate.delete({ where: { id: existing.id } })
    await audit(req.user.id, "DELETE_UPDATE", "Update", existing.id, existing.title, req.ip)
    publicCache = null // inv-delete
    res.json({ message: "Update deleted." })
  } catch (e) { fail(res, e, "deleteUpdate") }
}

// GET /api/tally/public/updates  (published only; aggregate figures, no names)
exports.publicList = async (req, res) => {
  try {
    if (publicCache && Date.now() - publicCache.at < 30000) { res.set("Cache-Control", "public, max-age=30"); return res.json(publicCache.value) }
    const rows = await prisma.tallyUpdate.findMany({ where: { isPublished: true }, orderBy: [{ weekEnding: "desc" }, { createdAt: "desc" }], take: 6 })
    const items = await Promise.all(rows.map(async (u) => {
      const key = dateToKey(u.weekEnding)
      let stats = null
      try { stats = await publicWeekFigures(key) } catch (e) { console.error("publicWeekFigures error:", e.message) }
      return { id: u.id, weekEnding: key, title: u.title, message: u.message, milestone: u.milestone, stats }
    }))
    const latest = await prisma.tallyWeeklyReport.findFirst({ orderBy: { weekEnding: "desc" }, select: { weekEnding: true } })
    res.set("Cache-Control", "public, max-age=30")
    const payload = { items, latestReport: latest ? { weekEnding: dateToKey(latest.weekEnding) } : null }
    publicCache = { at: Date.now(), value: payload }
    res.json(payload)
  } catch (e) { fail(res, e, "publicUpdates") }
}