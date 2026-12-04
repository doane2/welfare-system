const router = require("express").Router()
const auth = require("../middleware/tallyAuth")
const c = require("../controllers/tallyVerificationController")

router.use(auth)
router.get("/", c.list)
router.post("/auto-match", c.autoMatch)
router.post("/bulk-reject", c.bulkReject)
router.post("/:id/match", c.match)
router.post("/:id/reject", c.reject)
router.post("/:id/reopen", c.reopen)

module.exports = router