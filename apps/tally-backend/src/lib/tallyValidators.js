const MPESA_CODE_RX = /^[A-Z0-9]{10}$/
const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE_RX = /^\+?\d{9,15}$/

const clean = (v) => (typeof v === "string" ? v.trim() : "")
const normPhone = (v) => clean(v).replace(/[\s()-]/g, "")
const normalizeCode = (v) => clean(v).toUpperCase()
const isValidCode = (v) => MPESA_CODE_RX.test(v)
// "Panel-26", "panel 26", "PANEL26" all normalise to PANEL26
const normalizeReference = (v) => String(v || "").toUpperCase().replace(/[\s_-]+/g, "")
const isPanelReference = (v) => normalizeReference(v) === "PANEL26"

module.exports = { MPESA_CODE_RX, EMAIL_RX, PHONE_RX, clean, normPhone, normalizeCode, isValidCode, normalizeReference, isPanelReference }