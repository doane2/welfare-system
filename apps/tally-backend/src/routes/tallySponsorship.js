const router = require("express").Router()
const c = require("../controllers/tallySponsorshipController")
const auth = require("../middleware/tallyAuth")

router.use(auth)
router.get("/units", c.units)
router.get("/available", c.available)
router.post("/allocate", c.allocate)
router.delete("/allocations/:id", c.removeAllocation)
router.patch("/units/:id", c.updateUnit)

module.exports = router