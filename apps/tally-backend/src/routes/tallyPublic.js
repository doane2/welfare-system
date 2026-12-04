const router = require("express").Router()
const c = require("../controllers/tallyPublicController")
const updates = require("../controllers/tallyUpdatesController")
const reports = require("../controllers/tallyReportsController")
const inquiries = require("../controllers/tallyInquiriesController")
const verification = require("../controllers/tallyVerificationController")
const { publicReadLimiter, inquiryLimiter, claimLimiter, pdfLimiter } = require("../middleware/tallyRateLimit")

router.get("/summary", publicReadLimiter, c.summary)
router.get("/updates", publicReadLimiter, updates.publicList)
router.get("/report/latest.pdf", pdfLimiter, reports.publicLatestPdf)
router.post("/inquiries", inquiryLimiter, inquiries.submit)
router.post("/verification", claimLimiter, verification.submit)

module.exports = router