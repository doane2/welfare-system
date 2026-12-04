const router = require("express").Router()
const c = require("../controllers/tallyImportController")
const auth = require("../middleware/tallyAuth")

const rateLimit = require("express-rate-limit")
const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 15, standardHeaders: true, legacyHeaders: false,
  message: { message: "Too many uploads. Please wait a few minutes and try again." },
})

router.use(auth)
router.post("/upload", uploadLimiter, c.uploadMw, c.upload)
router.get("/batches", c.list)
router.get("/batches/:id", c.detail)
router.post("/batches/:id/commit", c.commit)
router.post("/batches/:id/discard", c.discard)

module.exports = router