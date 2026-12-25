// =====================================================================
// routes/auth.routes.js — Registration, Login, Logout & Current User
// =====================================================================

const express = require('express');
const bcrypt = require('bcryptjs');
const { db } = require('../config/db');
const { createSession, destroySession, requireAuth } = require('../middleware/auth');
const { isValidEmail } = require('../utils/validators');

const router = express.Router();

// POST /api/auth/register — Create a new customer account
router.post('/register', async (req, res, next) => {
  try {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    // Validation
    if (name.length < 2 || name.length > 80) {
      return res.status(400).json({
        success: false,
        message: 'Name must be between 2 and 80 characters.',
      });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address.',
      });
    }
    if (password.length < 6 || password.length > 100) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 6 characters long.',
      });
    }

    // Check if email is already registered
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email already exists.',
      });
    }

    // Securely hash password with bcrypt (salt rounds = 10)
    const passwordHash = await bcrypt.hash(password, 10);

    const result = db
      .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
      .run(name, email, passwordHash, 'customer');

    const userId = result.lastInsertRowid;
    createSession(res, userId);

    res.status(201).json({
      success: true,
      message: 'Account created successfully.',
      user: {
        id: userId,
        name,
        email,
        role: 'customer',
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/login — Authenticate existing user
router.post('/login', async (req, res, next) => {
  try {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (!isValidEmail(email) || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please enter both email and password.',
      });
    }

    const user = db
      .prepare('SELECT id, name, email, password_hash, role, created_at FROM users WHERE email = ?')
      .get(email);

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      });
    }

    const passwordMatches = await bcrypt.compare(password, user.password_hash);
    if (!passwordMatches) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      });
    }

    createSession(res, user.id);

    res.json({
      success: true,
      message: 'Logged in successfully.',
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        createdAt: user.created_at,
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/logout — End current session
router.post('/logout', (req, res) => {
  destroySession(req, res);
  res.json({
    success: true,
    message: 'Logged out successfully.',
  });
});

// GET /api/auth/me — Return logged-in user profile
router.get('/me', requireAuth, (req, res) => {
  res.json({
    success: true,
    user: req.user,
  });
});

module.exports = router;
