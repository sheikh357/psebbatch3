const express = require('express');
const rateLimit = require('express-rate-limit');
const cookie = require('cookie');
const { DatabaseSync } = require('node:sqlite');
const { randomBytes, scrypt, timingSafeEqual, createHash } = require('node:crypto');
const { promisify } = require('node:util');
const path = require('node:path');
const fs = require('node:fs');

const hashPassword = promisify(scrypt);
const sessionDuration = 7 * 24 * 60 * 60 * 1000;
const dummySalt = Buffer.alloc(16);
const dummyHash = Buffer.alloc(64);

function createApp({ databasePath, secureCookies = false } = {}) {
  const filename = databasePath || path.join(__dirname, 'data', 'app.sqlite');
  if (filename !== ':memory:') {
    fs.mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
  }
  const db = new DatabaseSync(filename);
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      salt BLOB NOT NULL,
      password_hash BLOB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
  `);

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));
  app.use(express.static(path.join(__dirname, 'public')));

  const authLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many attempts. Please try again later.' },
  });

  function jsonOnly(req, res, next) {
    if (!req.is('application/json')) {
      return res.status(415).json({ error: 'Content-Type must be application/json' });
    }
    return next();
  }

  function credentials(body) {
    if (!body || typeof body.email !== 'string' || typeof body.password !== 'string') return null;
    const email = body.email.trim().toLowerCase();
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        body.password.length < 8 || body.password.length > 1024) return null;
    return { email, password: body.password };
  }

  function sessionHash(req) {
    const token = cookie.parseCookie(req.headers.cookie || '').session;
    if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
    return createHash('sha256').update(token).digest('hex');
  }

  const cookieOptions = {
    httpOnly: true,
    secure: secureCookies,
    sameSite: 'strict',
    path: '/',
  };

  app.post('/signup', authLimit, jsonOnly, async (req, res) => {
    const input = credentials(req.body);
    if (!input) return res.status(400).json({ error: 'Enter a valid email and a password of 8 to 1024 characters.' });
    const salt = randomBytes(16);
    const passwordHash = await hashPassword(input.password, salt, 64);
    try {
      db.prepare('INSERT INTO users (email, salt, password_hash) VALUES (?, ?, ?)')
        .run(input.email, salt, passwordHash);
    } catch (error) {
      if (error.code === 'ERR_SQLITE_ERROR' && error.errcode === 2067) {
        return res.status(409).json({ error: 'An account with this email already exists.' });
      }
      throw error;
    }
    return res.status(201).json({ message: 'Account created. You can now log in.' });
  });

  app.post('/login', authLimit, jsonOnly, async (req, res) => {
    const input = credentials(req.body);
    if (!input) return res.status(400).json({ error: 'Enter a valid email and a password of 8 to 1024 characters.' });
    const user = db.prepare('SELECT id, salt, password_hash FROM users WHERE email = ?').get(input.email);
    const hash = await hashPassword(input.password, user ? user.salt : dummySalt, 64);
    if (!timingSafeEqual(hash, user ? user.password_hash : dummyHash) || !user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    const previous = sessionHash(req);
    if (previous) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(previous);
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
    const token = randomBytes(32).toString('hex');
    const digest = createHash('sha256').update(token).digest('hex');
    db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
      .run(digest, user.id, Date.now() + sessionDuration);
    res.setHeader('Set-Cookie', cookie.stringifySetCookie({
      ...cookieOptions,
      name: 'session',
      value: token,
      maxAge: sessionDuration / 1000,
    }));
    return res.json({ message: 'Login successful.' });
  });

  app.get('/api/me', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const digest = sessionHash(req);
    const user = digest && db.prepare(`
      SELECT users.email FROM sessions JOIN users ON sessions.user_id = users.id
      WHERE sessions.token_hash = ? AND sessions.expires_at > ?
    `).get(digest, Date.now());
    if (!user) return res.status(401).json({ error: 'Not logged in.' });
    return res.json({ email: user.email });
  });

  app.post('/logout', jsonOnly, (req, res) => {
    const digest = sessionHash(req);
    if (digest) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(digest);
    res.setHeader('Set-Cookie', cookie.stringifySetCookie({ ...cookieOptions, name: 'session', value: '', maxAge: 0 }));
    return res.json({ message: 'Logged out.' });
  });

  app.use((req, res) => res.status(404).json({ error: 'Not found.' }));
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON.' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request body too large.' });
    console.error('Request failed:', err);
    return res.status(500).json({ error: 'Internal server error.' });
  });
  app.locals.close = () => db.close();
  return app;
}

if (require.main === module) {
  const app = createApp({ secureCookies: process.env.SECURE_COOKIES === 'true' });
  const port = process.env.PORT || 3000;
  const host = process.env.HOST || '127.0.0.1';
  app.listen(port, host, () => console.log(`App listening on http://${host}:${port}`));
}

module.exports = { createApp };
