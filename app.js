const express = require('express');
const { randomBytes, scrypt, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');

const app = express();
const hashPassword = promisify(scrypt);
const users = new Map();

app.use(express.json({ limit: '16kb' }));

app.get('/', (req, res) => {
  res.json({ message: 'Hello from the API!' });
});

function getCredentials(body) {
  if (!body || typeof body.email !== 'string' || typeof body.password !== 'string') {
    return null;
  }

  const email = body.email.trim().toLowerCase();
  if (!email || email.length > 254 || body.password.length < 8 || body.password.length > 1024) {
    return null;
  }

  return { email, password: body.password };
}

app.post('/signup', async (req, res) => {
  const credentials = getCredentials(req.body);
  if (!credentials) {
    return res.status(400).json({ error: 'Provide an email and a password of 8 to 1024 characters' });
  }
  if (users.has(credentials.email)) {
    return res.status(409).json({ error: 'User already exists' });
  }

  const salt = randomBytes(16);
  const hash = await hashPassword(credentials.password, salt, 64);
  if (users.has(credentials.email)) {
    return res.status(409).json({ error: 'User already exists' });
  }
  users.set(credentials.email, { salt, hash });
  return res.status(201).json({ message: 'Signup successful' });
});

app.post('/login', async (req, res) => {
  const credentials = getCredentials(req.body);
  if (!credentials) {
    return res.status(400).json({ error: 'Provide an email and a password of 8 to 1024 characters' });
  }

  const user = users.get(credentials.email);
  if (!user) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  const hash = await hashPassword(credentials.password, user.salt, 64);
  if (!timingSafeEqual(hash, user.hash)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  return res.json({ message: 'Login successful' });
});

app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request body too large' });
  }
  return next(err);
});

if (require.main === module) {
  const port = process.env.PORT || 3000;
  app.listen(port, () => {
    console.log(`API listening on port ${port}`);
  });
}

module.exports = app;
