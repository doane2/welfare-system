const router = require("express").Router()
const c = require("../controllers/tallyContributionsController")
const auth = require("../middleware/tallyAuth")
const { requirePrimary } = require("../middleware/tallyRequireRole")

router.use(auth)
router.get("/", c.list)
router.get("/check-code/:code", c.checkCode)
router.post("/", c.create)
router.patch("/:id", c.update)
router.post("/:id/void", c.voidContribution)
router.post("/:id/restore", requirePrimary, c.restore)

module.exports = router