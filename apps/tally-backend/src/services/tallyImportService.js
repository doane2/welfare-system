// Stage, dedupe, match Panel-26, review, commit. Money is only added when a batch is COMMITTED.
const crypto = require("crypto")
const prisma = require("../lib/prisma")
const { HttpError } = require("../lib/tallyHttp")
const { MPESA_CODE_RX } = require("../lib/tallyValidators")
const { num } = require("../utils/tallyMoney")
const { audit } = require("./tallyAuditService")
const { getCampaign } = require("./tallyTotalsService")
const { invalidateLedgerCaches } = require("../lib/tallyRedis")
const parser = require("./tallyStatementParser")

const STATUSES = ["NEW", "DUPLICATE", "IGNORED", "INVALID"]
const nairobi = (d) => new Date(d).toLocaleString("en-KE", { timeZone: "Africa/Nairobi", dateStyle: "medium", timeStyle: "short" })
const ksh = (n) => `KSh ${Number(n).toLocaleString("en-KE")}`
const round2 = (n) => Math.round(n * 100) / 100
const chunk = (arr, n) => { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out }

function classify(r, seen, existing) {
  if (r.error) return { status: "INVALID", reason: r.error }
  if (r.reversal) return { status: "INVALID", reason: "Reversal or failed transaction. Check whether it relates to a payment already recorded." }
  if (r.refKind === "near") return { status: "INVALID", reason: `Reference "${r.reference}" looks like Panel-26 but is not an exact match. Record it manually if it is genuine.` }
  if (r.refKind !== "exact") return { status: "IGNORED", reason: r.direction === "debit" ? "Money out (not a payment received)." : "Different account reference." }
  if (r.direction === "debit") return { status: "IGNORED", reason: "Money out (not a payment received)." }
  if (!MPESA_CODE_RX.test(r.transactionCode)) return { status: "INVALID", reason: "The M-Pesa code is not in the expected format." }
  if (!(r.amount > 0)) return { status: "INVALID", reason: "The amount is not valid." }
  if (seen.has(r.transactionCode)) return { status: "DUPLICATE", reason: "Appears more than once in this file." }
  seen.add(r.transactionCode)
  const ex = existing.get(r.transactionCode)
  if (ex) {
    return { status: "DUPLICATE", reason: ex.status === "VOIDED" ? "Already recorded and then voided. Ask the primary administrator to restore it." : `Already in the register (${ksh(num(ex.amount))}).` }
  }
  return { status: "NEW", reason: null }
}

async function stage({ buffer, filename, password, adminId, ip }) {
  const ext = (String(filename).split(".").pop() || "").toLowerCase()
  const fileHash = crypto.createHash("sha256").update(buffer).digest("hex")

  const prior = await prisma.tallyImportBatch.findUnique({ where: { fileHash } })
  if (prior) {
    if (prior.status === "DISCARDED") await prisma.tallyImportBatch.delete({ where: { id: prior.id } })
    else throw new HttpError(409, `This exact file was already uploaded on ${nairobi(prior.createdAt)} (${prior.status === "COMMITTED" ? "imported" : "awaiting review"}).`, { code: "FILE_EXISTS", batchId: prior.id })
  }

  const recs = await parser.readStatement({ buffer, ext, password })
  if (!recs.length) {
    throw new HttpError(422, "No transactions were found in this file. Please upload the M-Pesa statement itself (scanned or photographed PDFs cannot be read). If this is the right file, send the layout to your developer.", { code: "NO_ROWS" })
  }

  const exactCodes = [...new Set(recs.filter((r) => r.refKind === "exact").map((r) => r.transactionCode))]
  const existing = new Map()
  for (const part of chunk(exactCodes, 1000)) {
    const found = await prisma.tallyContribution.findMany({ where: { transactionCode: { in: part } }, select: { transactionCode: true, status: true, amount: true } })
    found.forEach((f) => existing.set(f.transactionCode, f))
  }

  const seen = new Set()
  const counts = { NEW: 0, DUPLICATE: 0, IGNORED: 0, INVALID: 0 }
  const rowData = recs.map((r) => {
    const c = classify(r, seen, existing)
    counts[c.status] += 1
    return {
      rowNumber: r.rowNumber, transactionCode: r.transactionCode, amount: r.amount, transactionDate: r.transactionDate,
      reference: r.reference, payerDetails: r.payerDetails || null, status: c.status, reason: c.reason,
    }
  })

  let batch
  try {
  batch = await prisma.$transaction(async (tx) => {
    const b = await tx.tallyImportBatch.create({
      data: {
        filename: String(filename).slice(0, 200), fileType: ext, fileHash, status: "STAGED", totalRows: recs.length,
        newRows: counts.NEW, duplicateRows: counts.DUPLICATE, ignoredRows: counts.IGNORED, invalidRows: counts.INVALID, importedById: adminId,
      },
    })
    for (const part of chunk(rowData, 1000)) await tx.tallyImportRow.createMany({ data: part.map((r) => ({ ...r, batchId: b.id })) })
    return b
  }, { timeout: 60000, maxWait: 10000 })
  } catch (e) {
    if (e && e.code === "P2002") throw new HttpError(409, "This exact file was just uploaded by someone else. Open it from the import history.", { code: "FILE_EXISTS" })
    throw e
  }

  await audit(adminId, "IMPORT_STAGE", "ImportBatch", batch.id, `${filename}: ${recs.length} row(s), ${counts.NEW} new, ${counts.DUPLICATE} duplicate, ${counts.INVALID} to review`, ip)
  return batch
}

async function detail(id, { status, page, limit }) {
  const batch = await prisma.tallyImportBatch.findUnique({ where: { id }, include: { importedBy: { select: { fullName: true } } } })
  if (!batch) throw new HttpError(404, "Import batch not found.")

  const groups = await prisma.tallyImportRow.groupBy({ by: ["status"], where: { batchId: id }, _count: { _all: true }, _sum: { amount: true } })
  const counts = { NEW: 0, DUPLICATE: 0, IGNORED: 0, INVALID: 0 }
  const sums = { NEW: 0, DUPLICATE: 0, IGNORED: 0, INVALID: 0 }
  groups.forEach((g) => { counts[g.status] = g._count._all; sums[g.status] = num(g._sum.amount) })

  const where = { batchId: id }
  if (STATUSES.includes(status)) where.status = status
  const [rows, total] = await Promise.all([
    prisma.tallyImportRow.findMany({ where, orderBy: { rowNumber: "asc" }, skip: (page - 1) * limit, take: limit }),
    prisma.tallyImportRow.count({ where }),
  ])

  // Reconciliation: statement Panel-26 credits vs the register for the same period
  let reconciliation = null
  const range = await prisma.tallyImportRow.aggregate({ where: { batchId: id, transactionDate: { not: null } }, _min: { transactionDate: true }, _max: { transactionDate: true } })
  const from = range._min.transactionDate
  const to = range._max.transactionDate
  if (from && to) {
    const [register, allCodes] = await Promise.all([
      prisma.tallyContribution.findMany({
        where: { status: "VERIFIED", transactionDate: { gte: from, lte: to } },
        select: { transactionCode: true, amount: true, transactionDate: true, contributorName: true }, orderBy: { transactionDate: "asc" },
      }),
      prisma.tallyImportRow.findMany({ where: { batchId: id }, select: { transactionCode: true } }),
    ])
    const onStatement = new Set(allCodes.map((r) => r.transactionCode))
    const registerTotal = register.reduce((s, r) => s + num(r.amount), 0)
    const statementTotal = sums.NEW + sums.DUPLICATE
    const expectedAfter = batch.status === "COMMITTED" ? registerTotal : registerTotal + sums.NEW
    const missing = register.filter((r) => !onStatement.has(r.transactionCode))
    reconciliation = {
      from, to, statementTotal: round2(statementTotal), registerTotal: round2(registerTotal), expectedAfter: round2(expectedAfter),
      gap: round2(statementTotal - expectedAfter), missingCount: missing.length,
      missing: missing.slice(0, 20).map((r) => ({ transactionCode: r.transactionCode, amount: num(r.amount), transactionDate: r.transactionDate, contributorName: r.contributorName })),
    }
  }

  return {
    batch: {
      id: batch.id, filename: batch.filename, fileType: batch.fileType, status: batch.status, createdAt: batch.createdAt,
      committedAt: batch.committedAt, importedByName: batch.importedBy?.fullName || null, totalRows: batch.totalRows,
    },
    counts, sums, reconciliation,
    rows: rows.map((r) => ({ ...r, amount: r.amount === null ? null : num(r.amount) })),
    total, page, pages: Math.max(1, Math.ceil(total / limit)),
  }
}

async function commit(id, adminId, ip) {
  const batch = await prisma.tallyImportBatch.findUnique({ where: { id } })
  if (!batch) throw new HttpError(404, "Import batch not found.")
  if (batch.status !== "STAGED") throw new HttpError(409, batch.status === "COMMITTED" ? "This batch has already been imported." : "This batch was discarded.")

  const rows = await prisma.tallyImportRow.findMany({ where: { batchId: id, status: "NEW" }, orderBy: { rowNumber: "asc" } })
  if (!rows.length) throw new HttpError(400, "There are no new payments to import in this batch.")

  const campaign = await getCampaign()
  const taken = new Set()
  for (const part of chunk(rows.map((r) => r.transactionCode), 1000)) {
    const found = await prisma.tallyContribution.findMany({ where: { transactionCode: { in: part } }, select: { transactionCode: true } })
    found.forEach((f) => taken.add(f.transactionCode))
  }
  const toCreate = rows.filter((r) => !taken.has(r.transactionCode))
  const skipped = rows.filter((r) => taken.has(r.transactionCode))

  const idByCode = {}
  const data = toCreate.map((r) => {
    const cid = crypto.randomUUID()
    idByCode[r.transactionCode] = cid
    return {
      id: cid, campaignId: campaign.id, transactionCode: r.transactionCode, amount: r.amount, transactionDate: r.transactionDate,
      category: "GENERAL", department: "UNALLOCATED", contributorName: parser.extractName(r.payerDetails || ""), isAnonymous: false,
      notes: `Imported from ${batch.filename}`, status: "VERIFIED", source: "IMPORT", recordedById: adminId, importBatchId: batch.id,
    }
  })

  const created = await prisma.$transaction(async (tx) => {
    const flip = await tx.tallyImportBatch.updateMany({ where: { id, status: "STAGED" }, data: { status: "COMMITTED", committedAt: new Date() } })
    if (flip.count === 0) throw new HttpError(409, "This batch was already imported or discarded.")
    let n = 0
    for (const part of chunk(data, 500)) { const r = await tx.tallyContribution.createMany({ data: part, skipDuplicates: true }); n += r.count }
    return n
  }, { timeout: 60000, maxWait: 10000 })

  // Link rows to their contributions (non-critical bookkeeping)
  try {
    for (const part of chunk(toCreate, 25)) {
      await Promise.all(part.map((r) => prisma.tallyImportRow.update({ where: { id: r.id }, data: { contributionId: idByCode[r.transactionCode] } }).catch(() => null)))
    }
    for (const r of skipped) {
      await prisma.tallyImportRow.update({ where: { id: r.id }, data: { status: "DUPLICATE", reason: "Recorded by someone else while this import was open." } }).catch(() => null)
    }
  } catch (e) { console.error("import row link failed:", e.message) }

  // Real figure from the database: rows recorded by someone else during review are skipped by createMany
  const actual = await prisma.tallyContribution.aggregate({ where: { importBatchId: id }, _sum: { amount: true } })
  const total = num(actual._sum.amount)
  await audit(adminId, "IMPORT_COMMIT", "ImportBatch", id, `${batch.filename}: ${created} payment(s), ${ksh(total)} imported`, ip)
  await invalidateLedgerCaches()
  return { created, skipped: skipped.length, total: round2(total) }
}

async function discard(id, adminId, ip) {
  const batch = await prisma.tallyImportBatch.findUnique({ where: { id } })
  if (!batch) throw new HttpError(404, "Import batch not found.")
  if (batch.status !== "STAGED") throw new HttpError(409, "Only batches awaiting review can be discarded.")
  const r = await prisma.tallyImportBatch.updateMany({ where: { id, status: "STAGED" }, data: { status: "DISCARDED" } })
  if (r.count === 0) throw new HttpError(409, "This batch was already imported or discarded.")
  await audit(adminId, "IMPORT_DISCARD", "ImportBatch", id, `${batch.filename} discarded`, ip)
}

async function list() {
  const items = await prisma.tallyImportBatch.findMany({ orderBy: { createdAt: "desc" }, take: 25, include: { importedBy: { select: { fullName: true } } } })
  return items.map((b) => ({
    id: b.id, filename: b.filename, fileType: b.fileType, status: b.status, createdAt: b.createdAt, committedAt: b.committedAt,
    importedByName: b.importedBy?.fullName || null, totalRows: b.totalRows, newRows: b.newRows, duplicateRows: b.duplicateRows, invalidRows: b.invalidRows,
  }))
}

module.exports = { stage, detail, commit, discard, list }