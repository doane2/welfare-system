const prisma = require("../lib/prisma")

// GET /api/tally/audit-logs?page=1&limit=25
exports.list = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1)
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 25))
    const [items, total] = await Promise.all([
      prisma.tallyAuditLog.findMany({
        orderBy: { createdAt: "desc" }, skip: (page - 1) * limit, take: limit,
        include: { user: { select: { fullName: true, email: true } } },
      }),
      prisma.tallyAuditLog.count(),
    ])
    res.json({ items, total, page, pages: Math.max(1, Math.ceil(total / limit)) })
  } catch (e) {
    console.error("auditLogs error:", e.message)
    res.status(500).json({ message: "Something went wrong. Please try again." })
  }
}