// Seeds: the PRIMARY admin, the campaign (KSh 956,000) and the 8 sponsorship portions.
// Safe to re-run. To reset the primary password: npm run db:seed -- --reset-password
if (process.env.NODE_ENV !== "production") { require("dotenv").config() }
const bcrypt = require("bcrypt")
const prisma = require("../src/lib/prisma")
const cfg = require("../src/config/tallyConfig")
const policy = require("../src/lib/tallyPolicy")

const resetPassword = process.argv.includes("--reset-password")

async function main() {
  const email = (process.env.TALLY_PRIMARY_ADMIN_EMAIL || "").trim().toLowerCase()
  const name = (process.env.TALLY_PRIMARY_ADMIN_NAME || "").trim()
  const pass = process.env.TALLY_PRIMARY_ADMIN_PASSWORD || ""
  const phone = (process.env.TALLY_PRIMARY_ADMIN_PHONE || "+254000000000").trim()

  if (!email || !name) throw new Error("Set TALLY_PRIMARY_ADMIN_NAME and TALLY_PRIMARY_ADMIN_EMAIL in .env")

  const currentPrimary = await prisma.tallyAdmin.findFirst({ where: { isPrimary: true } })
  if (currentPrimary && currentPrimary.email !== email)
    throw new Error(`A primary admin already exists (${currentPrimary.email}). Refusing to create a second one.`)

  const existing = await prisma.tallyAdmin.findUnique({ where: { email } })
  if (existing) {
    const data = { fullName: name, role: "PRIMARY", isPrimary: true, isActive: true, mustChangePassword: false }
    if (resetPassword && pass) { data.password = await bcrypt.hash(pass, 10); data.tokenVersion = { increment: 1 } }
    await prisma.tallyAdmin.update({ where: { id: existing.id }, data })
    console.log("Primary admin updated:", email, resetPassword ? "(password reset)" : "(password unchanged)")
  } else {
    const problem = policy.validatePassword(pass)
    if (problem) throw new Error(`TALLY_PRIMARY_ADMIN_PASSWORD: ${problem}`)
    await prisma.tallyAdmin.create({
      data: { fullName: name, email, phone, password: await bcrypt.hash(pass, 10), role: "PRIMARY", isPrimary: true, isActive: true, mustChangePassword: false },
    })
    console.log("Primary admin created:", email)
  }

  const campaign = await prisma.tallyCampaign.upsert({
    where: { slug: cfg.CAMPAIGN_SLUG },
    update: {},
    create: {
      slug: cfg.CAMPAIGN_SLUG, name: "Crater LED Display Mission", targetAmount: cfg.TARGET_DEFAULT,
      milestonePercent: cfg.MILESTONE_PERCENT, paybill: cfg.PAYBILL, accountReference: cfg.ACCOUNT_REF,
    },
  })
  console.log("Campaign ready:", campaign.name, "target", String(campaign.targetAmount))

  for (let n = 1; n <= cfg.PORTION_COUNT; n++) {
    const screen = n <= cfg.PORTION_COUNT / 2 ? 1 : 2
    await prisma.tallySponsorshipUnit.upsert({
      where: { number: n },
      update: {},
      create: { campaignId: campaign.id, number: n, screen, label: `Screen ${screen} - Portion ${n}`, targetAmount: cfg.PORTION_AMOUNT },
    })
  }
  console.log(`Sponsorship portions ready: ${cfg.PORTION_COUNT} x KSh ${cfg.PORTION_AMOUNT}`)
}

main()
  .catch((e) => { console.error("Seed failed:", e.message); process.exitCode = 1 })
  .finally(async () => { await prisma.$disconnect(); process.exit(process.exitCode || 0) })