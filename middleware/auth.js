// =====================================================================
// middleware/auth.js — Secure session cookies stored in SQLite
// No passwords or sensitive user fields are ever sent back to clients.
// =====================================================================

const crypto = require('crypto');
const { db } = require('../config/db');

const COOKIE_NAME = 'av_session';

function getSessionDays() {
  const days = Number(process.env.SESSION_DAYS);
  return Number.isFinite(days) && days > 0 ? days : 7;
}

function getCookieOptions(maxAgeMs) {
  return {
    httpOnly: true, // Prevents browser JavaScript from reading the cookie
    sameSite: 'lax', // Protects against most CSRF attacks
    secure: process.env.NODE_ENV === 'production', // HTTPS only on Render
    path: '/',
    maxAge: maxAgeMs,
  };
}

/**
 * Creates a new random session token, saves it in SQLite, and sets cookie.
 */
function createSession(res, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const days = getSessionDays();
  const maxAgeMs = days * 24 * 60 * 60 * 1000;
  const expiresAt = new Date(Date.now() + maxAgeMs).toISOString();

  // Clean up any expired sessions for this user (ISO format matches expires_at)
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND expires_at <= ?').run(
    userId,
    new Date().toISOString()
  );

  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(
    token,
    userId,
    expiresAt
  );

  res.cookie(COOKIE_NAME, token, getCookieOptions(maxAgeMs));
}

/**
 * Removes the session from SQLite and clears the browser cookie.
 */
function destroySession(req, res) {
  const token = req.cookies?.[COOKIE_NAME];
  if (token) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  }
  res.clearCookie(COOKIE_NAME, getCookieOptions(0));
}

/**
 * Looks up the logged-in user from the cookie token (if present).
 */
function loadUserFromCookie(req) {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token || typeof token !== 'string') return null;

  const row = db
    .prepare(`
      SELECT u.id, u.name, u.email, u.role, u.created_at, s.expires_at
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token = ?
    `)
    .get(token);

  if (!row) return null;

  if (new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    createdAt: row.created_at,
  };
}

/**
 * Blocks unauthenticated visitors with HTTP 401.
 */
function requireAuth(req, res, next) {
  const user = loadUserFromCookie(req);
  if (!user) {
    return res.status(401).json({
      success: false,
      message: 'Please log in to continue.',
    });
  }
  req.user = user;
  next();
}

/**
 * Blocks non-admin visitors with HTTP 403.
 */
function requireAdmin(req, res, next) {
  requireAuth(req, res, () => {
    if (req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Admin access required.',
      });
    }
    next();
  });
}

module.exports = {
  COOKIE_NAME,
  createSession,
  destroySession,
  requireAuth,
  requireAdmin,
};
