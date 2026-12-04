const prisma = require("../lib/prisma")

// Fire-and-forget: an audit failure must never break the request
exports.audit = (userId, action, entity, entityId, details, ip) =>
  prisma.tallyAuditLog
    .create({ data: { userId: userId || null, action, entity, entityId: entityId || null, details: details || null, ip: ip || null } })
    .catch((e) => console.error("Audit log failed:", e.message))