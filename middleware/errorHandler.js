// =====================================================================
// middleware/errorHandler.js — Centralized JSON error handling
// =====================================================================

/**
 * Handles requests to unknown /api/* routes.
 */
function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    message: `API route not found: ${req.method} ${req.originalUrl}`,
  });
}

/**
 * Catches all thrown/forwarded errors and returns a clean JSON response.
 */
function errorHandler(err, req, res, next) {
  // Handle broken JSON in request body
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      success: false,
      message: 'Invalid JSON in request body.',
    });
  }

  // Handle SQLite unique constraint conflicts cleanly
  if (err && err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
    return res.status(409).json({
      success: false,
      message: 'A record with that value already exists.',
    });
  }

  const statusCode = err.statusCode || err.status || 500;
  const isServerError = statusCode >= 500;

  if (isServerError) {
    console.error('[Server Error]', err);
  }

  res.status(statusCode).json({
    success: false,
    message:
      isServerError && process.env.NODE_ENV === 'production'
        ? 'Something went wrong on the server. Please try again.'
        : err.message || 'Internal server error.',
  });
}

module.exports = { notFoundHandler, errorHandler };
