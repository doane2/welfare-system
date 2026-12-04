const router = require("express").Router()
const c = require("../controllers/tallyPledgesController")
const auth = require("../middleware/tallyAuth")

router.use(auth)
router.get("/", c.list)
router.get("/linkable", c.linkable)
router.post("/", c.create)
router.get("/:id", c.detail)
router.patch("/:id", c.update)
router.post("/:id/cancel", c.cancel)
router.post("/:id/reopen", c.reopen)
router.post("/:id/link", c.link)
router.post("/:id/unlink", c.unlink)

module.exports = router