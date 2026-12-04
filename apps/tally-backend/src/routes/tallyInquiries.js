const router = require("express").Router()
const auth = require("../middleware/tallyAuth")
const { requirePrimary } = require("../middleware/tallyRequireRole")
const c = require("../controllers/tallyInquiriesController")

router.use(auth)
router.get("/", c.list)
router.patch("/:id", c.setStatus)
router.delete("/:id", requirePrimary, c.remove)

module.exports = router