const jwt = require("jsonwebtoken")
const prisma = require("../lib/prisma")

module.exports = async function tallyAuth(req, res, next) {
  const secret = process.env.TALLY_JWT_SECRET
  if (!secret) {
    console.error("TALLY_JWT_SECRET is not defined")
    return res.status(500).json({ message: "Server configuration error" })
  }
  const header = req.headers.authorization
  if (!header || !header.startsWith("Bearer ")) return res.status(401).json({ message: "Authorization required" })

  let payload
  try {
    payload = jwt.verify(header.slice(7), secret, { audience: "tally-admin", algorithms: ["HS256"] })
  } catch (err) {
    if (err.name === "TokenExpiredError") return res.status(401).json({ message: "Session expired. Please log in again.", expired: true })
    return res.status(401).json({ message: "Invalid session. Please log in again." })
  }

  let admin
  try {
    admin = await prisma.tallyAdmin.findUnique({
      where: { id: payload.id },
      select: { id: true, email: true, fullName: true, phone: true, role: true, isPrimary: true, isActive: true, tokenVersion: true },
    })
  } catch (err) {
    console.error("Auth lookup failed:", err.message)
    return res.status(503).json({ message: "Service temporarily unavailable. Please try again." })
  }

  if (!admin) return res.status(401).json({ message: "Account no longer exists.", expired: true })
  if (!admin.isActive) return res.status(401).json({ message: "This account has been deactivated.", deactivated: true })
  if ((payload.tv || 0) !== admin.tokenVersion) return res.status(401).json({ message: "Your session has ended. Please log in again.", expired: true })

  req.user = admin
  next()
}