const router = require("express").Router()
const c = require("../controllers/tallyAdminsController")
const auth = require("../middleware/tallyAuth")
const { requirePrimary } = require("../middleware/tallyRequireRole")

router.use(auth, requirePrimary)
router.get("/", c.listAdmins)
router.post("/", c.createAdmin)
router.patch("/:id", c.updateAdmin)
router.post("/:id/deactivate", c.deactivateAdmin)
router.post("/:id/reactivate", c.reactivateAdmin)
router.post("/:id/reset-credentials", c.resetCredentials)
router.delete("/:id", c.deleteAdmin)

module.exports = router