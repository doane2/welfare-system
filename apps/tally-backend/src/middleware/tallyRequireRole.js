exports.requirePrimary = (req, res, next) =>
  req.user && req.user.isPrimary
    ? next()
    : res.status(403).json({ message: "Only the primary administrator can do this." })