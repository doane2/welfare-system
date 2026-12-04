const router = require("express").Router()
const auth = require("../middleware/tallyAuth")
const c = require("../controllers/tallyReportsController")

router.use(auth)
router.get("/", c.list)
router.post("/generate", c.generate)
router.get("/:id/pdf", c.pdf)
router.get("/:id", c.get)

module.exports = router