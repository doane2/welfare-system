class HttpError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra }
}
const fail = (res, e, label) => {
  if (e instanceof HttpError) return res.status(e.status).json({ message: e.message, ...(e.extra || {}) })
  console.error(`${label} error:`, e.message)
  return res.status(500).json({ message: "Something went wrong. Please try again." })
}
module.exports = { HttpError, fail }