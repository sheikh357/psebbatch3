const { test } = require('node:test');
const assert = require('node:assert/strict');
const app = require('./app');

test('signup and login validate credentials', async (t) => {
  const server = app.listen(0);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (path, body) => fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const credentials = { email: 'user@example.com', password: 'password123' };

  assert.equal((await post('/signup', { ...credentials, password: 'short' })).status, 400);
  assert.equal((await post('/signup', credentials)).status, 201);
  assert.equal((await post('/signup', { ...credentials, email: 'USER@example.com' })).status, 409);
  assert.equal((await post('/login', { ...credentials, password: 'wrong-password' })).status, 401);
  assert.equal((await post('/login', { ...credentials, email: 'missing@example.com' })).status, 401);
  assert.equal((await post('/login', credentials)).status, 200);
  assert.equal((await fetch(base)).status, 200);
  assert.equal((await fetch(`${base}/missing`)).status, 404);
});

test('concurrent signup cannot replace an existing user', async (t) => {
  const server = app.listen(0);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const signup = password => fetch(`${base}/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'race@example.com', password }),
  });
  const responses = await Promise.all([signup('password-one'), signup('password-two')]);
  assert.deepEqual(responses.map(response => response.status).sort(), [201, 409]);
});
