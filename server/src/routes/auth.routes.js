import express from 'express';
import bcrypt from 'bcrypt';
import pool from '../db/pool.js';
import { signAuthToken } from '../middleware/auth.js';

const router = express.Router();

const BCRYPT_SALT_ROUNDS = 10;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function toSafeUser(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    created_at: row.created_at,
  };
}

router.post('/signup', async (req, res) => {
  const { name, email, password } = req.body ?? {};

  const trimmedName = typeof name === 'string' ? name.trim() : '';
  const normalizedEmail = normalizeEmail(email);

  if (!trimmedName || trimmedName.length > 100) {
    return res.status(400).json({
      error: 'Name is required and must be between 1 and 100 characters.',
    });
  }

  if (!normalizedEmail || normalizedEmail.length > 255 || !EMAIL_REGEX.test(normalizedEmail)) {
    return res.status(400).json({
      error: 'A valid email address is required.',
    });
  }

  if (typeof password !== 'string' || password.length < 6 || password.length > 72) {
    return res.status(400).json({
      error: 'Password is required and must be between 6 and 72 characters.',
    });
  }

  try {
    const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);

    // Always force role to 'fan' server-side; never trust client-supplied role.
    const result = await pool.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, $2, $3, 'fan')
       RETURNING id, name, email, role, created_at`,
      [trimmedName, normalizedEmail, passwordHash]
    );

    const user = toSafeUser(result.rows[0]);
    const token = signAuthToken(user);

    return res.status(201).json({ token, user });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }
    if (err.message === 'JWT_SECRET is missing in server/.env') {
      console.error(err.message);
      return res.status(500).json({ error: 'Server authentication configuration error.' });
    }
    console.error('Signup error:', err.message);
    return res.status(500).json({ error: 'Failed to create account.' });
  }
});

router.post('/login', async (req, res) => {
  const { email, password } = req.body ?? {};

  const normalizedEmail = normalizeEmail(email);

  if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
    return res.status(400).json({ error: 'A valid email address is required.' });
  }

  if (typeof password !== 'string' || password.length === 0) {
    return res.status(400).json({ error: 'Password is required.' });
  }

  try {
    const result = await pool.query(
      `SELECT id, name, email, password_hash, role, created_at
       FROM users
       WHERE email = $1
       LIMIT 1`,
      [normalizedEmail]
    );

    if (result.rowCount === 0) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const row = result.rows[0];
    const passwordMatches = await bcrypt.compare(password, row.password_hash);

    if (!passwordMatches) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const user = toSafeUser(row);
    const token = signAuthToken(user);

    return res.status(200).json({ token, user });
  } catch (err) {
    if (err.message === 'JWT_SECRET is missing in server/.env') {
      console.error(err.message);
      return res.status(500).json({ error: 'Server authentication configuration error.' });
    }
    console.error('Login error:', err.message);
    return res.status(500).json({ error: 'Failed to log in.' });
  }
});

export default router;
