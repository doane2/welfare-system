const router = require("express").Router()
const c = require("../controllers/tallyAuditLogsController")
const auth = require("../middleware/tallyAuth")

router.get("/", auth, c.list)

module.exports = router