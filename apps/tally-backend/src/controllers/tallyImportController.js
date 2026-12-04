// M-Pesa statement upload, staging, review, commit
const multer = require("multer")
const { HttpError, fail } = require("../lib/tallyHttp")
const svc = require("../services/tallyImportService")

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 } }).single("file")

exports.uploadMw = (req, res, next) => {
  upload(req, res, (err) => {
    if (!err) return next()
    const msg = err.code === "LIMIT_FILE_SIZE" ? "The file is too large (maximum 10 MB)." : "The upload failed. Please try again."
    res.status(400).json({ message: msg })
  })
}

// POST /api/tally/import/upload   (multipart: file, password?)
exports.upload = async (req, res) => {
  try {
    if (!req.file) throw new HttpError(400, "Choose a statement file to upload.")
    const name = req.file.originalname || "statement"
    if (!/\.(pdf|csv|xlsx)$/i.test(name)) throw new HttpError(400, "Please upload a PDF, CSV or Excel (.xlsx) statement.")
    const head = req.file.buffer.subarray(0, 5).toString("latin1")
    const ext = name.split(".").pop().toLowerCase()
    if ((ext === "pdf" && !head.startsWith("%PDF")) || (ext === "xlsx" && !head.startsWith("PK")))
      throw new HttpError(400, "The file content does not match its type. Please upload the original statement file.")
    const password = typeof req.body?.password === "string" && req.body.password ? req.body.password : undefined
    const batch = await svc.stage({ buffer: req.file.buffer, filename: name, password, adminId: req.user.id, ip: req.ip })
    res.status(201).json({ message: "Statement read. Please review it before importing.", batchId: batch.id })
  } catch (e) { fail(res, e, "importUpload") }
}

// GET /api/tally/import/batches
exports.list = async (req, res) => {
  try { res.json({ items: await svc.list() }) } catch (e) { fail(res, e, "importList") }
}

// GET /api/tally/import/batches/:id?status=&page=&limit=
exports.detail = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1)
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit) || 50))
    res.json(await svc.detail(req.params.id, { status: req.query.status, page, limit }))
  } catch (e) { fail(res, e, "importDetail") }
}

// POST /api/tally/import/batches/:id/commit
exports.commit = async (req, res) => {
  try {
    const r = await svc.commit(req.params.id, req.user.id, req.ip)
    res.json({ message: `Imported ${r.created} payment(s) worth KSh ${Number(r.total).toLocaleString("en-KE")}.`, ...r })
  } catch (e) { fail(res, e, "importCommit") }
}

// POST /api/tally/import/batches/:id/discard
exports.discard = async (req, res) => {
  try {
    await svc.discard(req.params.id, req.user.id, req.ip)
    res.json({ message: "Batch discarded. Nothing was added to the tally." })
  } catch (e) { fail(res, e, "importDiscard") }
}