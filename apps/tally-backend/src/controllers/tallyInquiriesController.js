// Tally Inquiries: contact-form inbox.
const prisma = require("../lib/prisma")
const { HttpError, fail } = require("../lib/tallyHttp")
const { clean, normPhone, EMAIL_RX, PHONE_RX } = require("../lib/tallyValidators")
const { audit } = require("../services/tallyAuditService")
const mailer = require("../services/tallyAdminMailer")

const STATUSES = ["NEW", "READ", "RESOLVED"]
const present = (i) => ({
  id: i.id, fullName: i.fullName, email: i.email, phone: i.phone, subject: i.subject, message: i.message, status: i.status, createdAt: i.createdAt,
})

// POST /api/tally/public/inquiries
exports.submit = async (req, res) => {
  try {
    const b = req.body || {}
    const thanks = { message: "Thank you. Your message has been sent to the fundraising team." }
    if (clean(b.website)) return res.status(201).json(thanks) // honeypot: pretend success

    const fullName = clean(b.fullName).slice(0, 120)
    const email = clean(b.email).slice(0, 160)
    const phone = normPhone(b.phone)
    const subject = clean(b.subject).slice(0, 150)
    const message = clean(b.message).slice(0, 2000)

    if (fullName.length < 2) throw new HttpError(400, "Please enter your full name.")
    if (!email && !phone) throw new HttpError(400, "Please give an email address or a phone number so we can reply.")
    if (email && !EMAIL_RX.test(email)) throw new HttpError(400, "The email address is not valid.")
    if (phone && !PHONE_RX.test(phone)) throw new HttpError(400, "The phone number is not valid.")
    if (subject.length < 3) throw new HttpError(400, "Please enter a subject.")
    if (message.length < 10) throw new HttpError(400, "Please write a message (at least 10 characters).")

    const inquiry = await prisma.tallyInquiry.create({ data: { fullName, email: email || null, phone: phone || null, subject, message } })
    audit(null, "PUBLIC_INQUIRY", "Inquiry", inquiry.id, subject, req.ip)
    mailer.sendInquiryNotification({ fullName, email, phone, subject, message }).catch((e) => console.error("Inquiry email failed:", e.message))
    res.status(201).json(thanks)
  } catch (e) { fail(res, e, "submitInquiry") }
}

// GET /api/tally/inquiries
exports.list = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1)
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20))
    const q = clean(req.query.q)
    const where = {}
    if (STATUSES.includes(req.query.status)) where.status = req.query.status
    if (q) where.OR = [
      { fullName: { contains: q, mode: "insensitive" } },
      { subject: { contains: q, mode: "insensitive" } },
      { message: { contains: q, mode: "insensitive" } },
    ]
    const [items, total, newCount] = await Promise.all([
      prisma.tallyInquiry.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * limit, take: limit }),
      prisma.tallyInquiry.count({ where }),
      prisma.tallyInquiry.count({ where: { status: "NEW" } }),
    ])
    res.json({ items: items.map(present), total, page, pages: Math.max(1, Math.ceil(total / limit)), newCount })
  } catch (e) { fail(res, e, "listInquiries") }
}

// PATCH /api/tally/inquiries/:id   { status }
exports.setStatus = async (req, res) => {
  try {
    const status = req.body?.status
    if (!STATUSES.includes(status)) throw new HttpError(400, "Invalid status.")
    const existing = await prisma.tallyInquiry.findUnique({ where: { id: req.params.id } })
    if (!existing) throw new HttpError(404, "Message not found.")
    const i = await prisma.tallyInquiry.update({ where: { id: existing.id }, data: { status } })
    await audit(req.user.id, "INQUIRY_STATUS", "Inquiry", i.id, `${existing.status} -> ${status}`, req.ip)
    res.json({ message: "Updated.", inquiry: present(i) })
  } catch (e) { fail(res, e, "setInquiryStatus") }
}

// DELETE /api/tally/inquiries/:id   (primary admin)
exports.remove = async (req, res) => {
  try {
    const existing = await prisma.tallyInquiry.findUnique({ where: { id: req.params.id } })
    if (!existing) throw new HttpError(404, "Message not found.")
    await prisma.tallyInquiry.delete({ where: { id: existing.id } })
    await audit(req.user.id, "DELETE_INQUIRY", "Inquiry", existing.id, existing.subject, req.ip)
    res.json({ message: "Message deleted." })
  } catch (e) { fail(res, e, "deleteInquiry") }
}