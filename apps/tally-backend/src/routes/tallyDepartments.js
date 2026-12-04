const router = require("express").Router()
const c = require("../controllers/tallyDepartmentsController")
const auth = require("../middleware/tallyAuth")

router.use(auth)
router.get("/summary", c.summary)
router.get("/unallocated", c.unallocated)
router.post("/assign", c.assign)

module.exports = router