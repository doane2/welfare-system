// Weekly PDF: Crater SDA logo header, Doane Brightpath Digital footer on every page.
// Rendered from the stored snapshot, so past reports never change.
const PDFDocument = require("pdfkit")
const fs = require("fs")
const path = require("path")

const GREEN = "#247a58", GOLD = "#d9a441", SOFT = "#f5f6f8", INK = "#1f2937", MUTED = "#6b7280"
const LOGO = path.join(__dirname, "..", "assets", "crater-logo.png")
const FOOTER = "Powered by Doane Brightpath Digital \u00b7 www.doanebrightpathdigital.com"
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const DEPT = { MEN: "Men", WOMEN: "Women", CHILDREN: "Children", YOUTH: "Youth", UNALLOCATED: "Not specified" }

const ksh = (n) => `KSh ${Number(n || 0).toLocaleString("en-KE", { maximumFractionDigits: 2 })}`
const fmtKey = (k) => `${Number(k.slice(8, 10))} ${MON[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}`
const fmtStamp = (iso) => new Date(iso).toLocaleString("en-KE", { timeZone: "Africa/Nairobi", dateStyle: "medium", timeStyle: "short" })
const fmtDay = (iso) => new Date(iso).toLocaleDateString("en-KE", { timeZone: "Africa/Nairobi", day: "numeric", month: "short" })

function buildWeeklyPdf(snap, { audience = "public" } = {}) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: "A4", margin: 48, bufferPages: true,
        info: { Title: `Weekly Fundraising Report - week ending ${fmtKey(snap.weekEnding)}`, Author: "SDA Church Crater" },
      })
      const chunks = []
      doc.on("data", (c) => chunks.push(c))
      doc.on("end", () => resolve(Buffer.concat(chunks)))
      doc.on("error", reject)

      const L = 48
      const W = doc.page.width - 96
      const need = (h) => { if (doc.y + h > doc.page.height - 70) doc.addPage() }

      const header = () => {
        doc.save()
        doc.rect(0, 0, doc.page.width, 6).fill(GOLD)
        if (fs.existsSync(LOGO)) { try { doc.image(LOGO, L, 20, { fit: [52, 46] }) } catch (e) { /* logo is optional */ } }
        doc.fillColor(GREEN).font("Helvetica-Bold").fontSize(15).text("Crater LED Display Mission", L + 62, 26, { lineBreak: false })
        doc.fillColor(MUTED).font("Helvetica").fontSize(9).text("SDA Church Crater, Nakuru - Weekly Fundraising Report", L + 62, 46, { lineBreak: false })
        doc.moveTo(L, 74).lineTo(doc.page.width - L, 74).lineWidth(0.8).strokeColor(GOLD).stroke()
        doc.restore()
        doc.x = L
        doc.y = 90
      }
      doc.on("pageAdded", header)
      header()

      const section = (t) => {
        need(70)
        doc.moveDown(0.8)
        doc.font("Helvetica-Bold").fontSize(12).fillColor(GREEN).text(t, L, doc.y, { width: W })
        const y = doc.y + 2
        doc.moveTo(L, y).lineTo(L + 36, y).lineWidth(2).strokeColor(GOLD).stroke()
        doc.y = y + 8
      }
      const para = (t) => { doc.font("Helvetica").fontSize(10).fillColor(INK).text(t, L, doc.y, { width: W, lineGap: 2 }) }

      const table = (cols, rows, totals) => {
        const widths = cols.map((c) => c.w * W)
        const rowH = 20
        const draw = (cells, kind) => {
          const y = doc.y
          if (kind === "head") doc.rect(L, y, W, rowH).fill(GREEN)
          else if (kind === "total") doc.rect(L, y, W, rowH).fill("#e8efe9")
          else if (kind === "alt") doc.rect(L, y, W, rowH).fill(SOFT)
          let x = L
          cells.forEach((cell, i) => {
            doc.fillColor(kind === "head" ? "#ffffff" : INK)
              .font(kind === "head" || kind === "total" ? "Helvetica-Bold" : "Helvetica").fontSize(9)
              .text(String(cell), x + 6, y + 6, { width: widths[i] - 12, align: cols[i].align || "left", lineBreak: false, ellipsis: true })
            x += widths[i]
          })
          doc.y = y + rowH
        }
        const head = cols.map((c) => c.label)
        need(rowH * 3)
        draw(head, "head")
        rows.forEach((r, i) => {
          if (doc.y + rowH > doc.page.height - 70) { doc.addPage(); draw(head, "head") }
          draw(r, i % 2 ? "alt" : "plain")
        })
        if (totals) {
          if (doc.y + rowH > doc.page.height - 70) doc.addPage()
          draw(totals, "total")
        }
        doc.y += 6
      }

      // ---- Title
      doc.font("Helvetica-Bold").fontSize(20).fillColor(INK).text("Weekly Fundraising Report", L, doc.y, { width: W })
      doc.font("Helvetica").fontSize(11).fillColor(GREEN)
        .text(`Week ending Sunday ${fmtKey(snap.weekEnding)}  (${fmtKey(snap.weekStart)} - ${fmtKey(snap.weekEnding)})`, L, doc.y + 2, { width: W })
      doc.fontSize(8.5).fillColor(MUTED).text(`Generated ${fmtStamp(snap.generatedAt)} (Africa/Nairobi)`, L, doc.y + 2, { width: W })
      doc.y += 14

      // ---- KPI cards
      const kpis = [
        ["Total verified", ksh(snap.collected)], ["Raised this week", ksh(snap.newTotal)],
        ["Remaining", ksh(snap.remaining)], ["Progress", `${snap.percent}%`],
      ]
      const gap = 10, bw = (W - gap * 3) / 4, bh = 54, y0 = doc.y
      kpis.forEach((k, i) => {
        const x = L + i * (bw + gap)
        doc.roundedRect(x, y0, bw, bh, 8).fill(SOFT)
        doc.fillColor(MUTED).font("Helvetica").fontSize(8).text(k[0].toUpperCase(), x + 10, y0 + 10, { width: bw - 20, lineBreak: false })
        doc.fillColor(i === 3 ? GOLD : GREEN).font("Helvetica-Bold").fontSize(i === 3 ? 16 : 11.5).text(k[1], x + 10, y0 + 26, { width: bw - 20, lineBreak: false })
      })
      doc.y = y0 + bh + 16

      // ---- Progress bar with milestone tick
      const by = doc.y
      doc.roundedRect(L, by, W, 12, 6).fill("#e5e7eb")
      const fw = Math.max(0, Math.min(1, snap.percent / 100)) * W
      if (fw > 0) doc.roundedRect(L, by, Math.max(fw, 12), 12, 6).fill(GREEN)
      const mx = L + (W * snap.milestonePercent) / 100
      doc.rect(mx - 1, by - 3, 2, 18).fill(GOLD)
      doc.fillColor(MUTED).font("Helvetica").fontSize(8).text(`${snap.milestonePercent}% milestone`, mx - 40, by + 17, { width: 80, align: "center", lineBreak: false })
      doc.y = by + 38

      // ---- Summary
      para(`${snap.newCount} verified contribution${snap.newCount === 1 ? "" : "s"} totalling ${ksh(snap.newTotal)} were received this week. ` +
        `Cumulative verified collections stand at ${ksh(snap.collected)} of the ${ksh(snap.target)} target, from ${snap.contributorCount} contributor${snap.contributorCount === 1 ? "" : "s"}.`)

      // ---- Committee message
      if (snap.committeeMessage) {
        section("Message from the fundraising committee")
        doc.font("Helvetica-Oblique").fontSize(10)
        const h = doc.heightOfString(snap.committeeMessage, { width: W - 28, lineGap: 2 }) + 20
        need(h + 4)
        const y = doc.y
        doc.rect(L, y, W, h).fill(SOFT)
        doc.rect(L, y, 3, h).fill(GOLD)
        doc.fillColor(INK).text(snap.committeeMessage, L + 16, y + 10, { width: W - 28, lineGap: 2 })
        doc.y = y + h + 8
      }

      // ---- Milestones
      section("Milestones")
      table(
        [{ label: "Milestone", w: 0.25 }, { label: "Amount", w: 0.3, align: "right" }, { label: "Status", w: 0.45 }],
        snap.milestones.map((m) => [`${m.percent}%`, ksh(m.amount), m.achievedThisWeek ? "Achieved this week" : m.reached ? "Reached" : "Not yet reached"])
      )
      if (snap.milestoneDeadline) para(`${snap.milestonePercent}% milestone offer period ends: ${fmtStamp(snap.milestoneDeadline)}.`)

      // ---- Departments
      section("Departmental progress")
      const dTotalRaised = snap.departments.reduce((s, d) => s + d.raised, 0)
      const dTotalTarget = snap.departments.reduce((s, d) => s + d.target, 0)
      const dTotalNew = snap.departments.reduce((s, d) => s + d.newThisWeek, 0)
      table(
        [{ label: "Department", w: 0.22 }, { label: "Target", w: 0.2, align: "right" }, { label: "Raised to date", w: 0.22, align: "right" },
         { label: "Progress", w: 0.14, align: "right" }, { label: "This week", w: 0.22, align: "right" }],
        snap.departments.map((d) => [d.label, ksh(d.target), ksh(d.raised), `${d.percent}%`, ksh(d.newThisWeek)]),
        ["Total allocated", ksh(dTotalTarget), ksh(dTotalRaised), "", ksh(dTotalNew)]
      )
      if (snap.unallocated > 0) para(`Not yet assigned to a department: ${ksh(snap.unallocated)} (included in the overall total, never counted twice).`)

      // ---- Sponsorship
      section("Sponsorship status")
      para(`${snap.portionsAdopted} of ${snap.portions.length} sponsorship portions fully adopted.`)
      doc.moveDown(0.4)
      table(
        [{ label: "Portion", w: 0.2 }, { label: "Screen", w: 0.15 }, { label: "Target", w: 0.22, align: "right" }, { label: "Raised", w: 0.22, align: "right" }, { label: "Status", w: 0.21 }],
        snap.portions.map((p) => [`Portion ${p.number}`, `Screen ${p.screen}`, ksh(p.target), ksh(p.raised), p.adopted ? "Adopted" : p.raised > 0 ? `${p.percent}% funded` : "Available"])
      )

      // ---- Pledges
      section("Pledges versus actual collections")
      para(`Pledges are tracked separately and are not part of the verified total. ${snap.pledges.count} active pledge${snap.pledges.count === 1 ? "" : "s"}: ` +
        `${ksh(snap.pledges.pledged)} pledged, ${ksh(snap.pledges.received)} received, ${ksh(snap.pledges.outstanding)} outstanding; ${snap.pledges.fulfilled} fully paid.`)
      if (snap.pledges.byDepartment.length) {
        doc.moveDown(0.4)
        table(
          [{ label: "Department", w: 0.31 }, { label: "Pledged", w: 0.23, align: "right" }, { label: "Received", w: 0.23, align: "right" }, { label: "Outstanding", w: 0.23, align: "right" }],
          snap.pledges.byDepartment.map((d) => [d.label, ksh(d.pledged), ksh(d.received), ksh(Math.max(0, d.pledged - d.received))])
        )
      }

      // ---- New contributions (admin copy only)
      if (audience === "admin") {
        section("New contributions this week")
        if (!snap.contributions || !snap.contributions.length) para("No verified contributions were received this week.")
        else {
          table(
            [{ label: "Date", w: 0.16 }, { label: "Contributor", w: 0.4 }, { label: "Department", w: 0.22 }, { label: "Amount", w: 0.22, align: "right" }],
            snap.contributions.map((c) => [fmtDay(c.date), c.name, DEPT[c.department] || c.department, ksh(c.amount)]),
            ["Total", "", "", ksh(snap.newTotal)]
          )
        }
      }

      // ---- Notes
      section("Notes")
      para("All figures come from contributions verified and recorded by authorised church financial administrators. Pledges and department or sponsorship allocations are classifications of verified contributions and are never added to the total twice." +
        (audience === "public" ? " Contributor names are not shown in this public version." : " This copy is for church leadership and includes contributor names."))

      // ---- Footer + page numbers on every page
      const range = doc.bufferedPageRange()
      for (let i = range.start; i < range.start + range.count; i++) {
        doc.switchToPage(i)
        const mb = doc.page.margins.bottom
        doc.page.margins.bottom = 0
        doc.moveTo(L, doc.page.height - 52).lineTo(L + W, doc.page.height - 52).lineWidth(0.5).strokeColor(GOLD).stroke()
        doc.font("Helvetica").fontSize(8).fillColor(MUTED).text(FOOTER, L, doc.page.height - 43, { width: W, align: "center", lineBreak: false })
        doc.text(`Page ${i + 1} of ${range.count}`, L, doc.page.height - 31, { width: W, align: "center", lineBreak: false })
        doc.page.margins.bottom = mb
      }
      doc.end()
    } catch (e) { reject(e) }
  })
}

module.exports = { buildWeeklyPdf }