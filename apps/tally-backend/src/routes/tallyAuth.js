const router = require("express").Router()
const rateLimit = require("express-rate-limit")
const c = require("../controllers/tallyAuthController")
const auth = require("../middleware/tallyAuth")

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false,
  message: { message: "Too many attempts. Please try again later." },
})

router.post("/login", limiter, c.login)
router.post("/verify-otp", limiter, c.verifyOtp)
router.post("/accept-invite", limiter, c.acceptInvite)
router.get("/profile", auth, c.profile)
router.put("/change-password", limiter, auth, c.changePassword)

module.exports = router