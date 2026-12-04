// Rate limits for public endpoints (per IP). Login has its own lockout in the auth controller.
const rateLimit = require("express-rate-limit")

const make = (limit, windowMs, message) =>
  rateLimit({ windowMs, limit, standardHeaders: true, legacyHeaders: false, message: { message } })

module.exports = {
  publicReadLimiter: make(120, 60 * 1000, "Too many requests. Please slow down."),
  inquiryLimiter: make(5, 60 * 60 * 1000, "Too many messages sent from this connection. Please try again later."),
  claimLimiter: make(10, 60 * 60 * 1000, "Too many submissions from this connection. Please try again later."),
  pdfLimiter: make(10, 60 * 1000, "Too many report downloads. Please wait a minute and try again."),
}