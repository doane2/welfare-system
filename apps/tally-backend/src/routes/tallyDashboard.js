const router = require("express").Router()
const c = require("../controllers/tallyDashboardController")
const auth = require("../middleware/tallyAuth")

router.get("/overview", auth, c.overview)
router.get("/charts", auth, c.charts)

module.exports = router