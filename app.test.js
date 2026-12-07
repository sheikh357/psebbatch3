const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('./app');

test('signup, login, persisted sessions, and logout', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nodeapp-test-'));
  const databasePath = path.join(dir, 'test.sqlite');
  let app = createApp({ databasePath });
  let server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    app.locals.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  let base = `http://127.0.0.1:${server.address().port}`;
  const post = (url, body, session) => fetch(`${base}${url}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(session ? { Cookie: session } : {}) },
    body: JSON.stringify(body),
  });
  const user = { email: 'user@example.com', password: 'password123' };
  assert.equal((await fetch(base)).status, 200);
  assert.equal((await post('/signup', { ...user, password: 'short' })).status, 400);
  assert.equal((await post('/signup', user)).status, 201);
  assert.equal((await post('/signup', { ...user, email: 'USER@example.com' })).status, 409);
  assert.equal((await post('/login', { ...user, password: 'wrong-password' })).status, 401);
  assert.equal((await post('/login', { ...user, email: 'missing@example.com' })).status, 401);
  assert.equal((await fetch(`${base}/api/me`)).status, 401);
  const login = await post('/login', user);
  assert.equal(login.status, 200);
  const session = login.headers.get('set-cookie').split(';')[0];
  assert.match(login.headers.get('set-cookie'), /HttpOnly/);
  assert.deepEqual(await (await fetch(`${base}/api/me`, { headers: { Cookie: session } })).json(), { email: user.email });

  await new Promise(resolve => server.close(resolve));
  app.locals.close();
  app = createApp({ databasePath });
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await fetch(`${base}/api/me`, { headers: { Cookie: session } })).status, 200);
  assert.equal((await post('/logout', {}, session)).status, 200);
  assert.equal((await fetch(`${base}/api/me`, { headers: { Cookie: session } })).status, 401);
  assert.equal((await post('/login', user)).status, 200);
  assert.equal((await fetch(`${base}/missing`)).status, 404);
  assert.equal((await fetch(`${base}/logout`, { method: 'POST' })).status, 415);
});

test('concurrent signup creates only one account', async (t) => {
  const app = createApp({ databasePath: ':memory:' });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    app.locals.close();
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const signup = password => fetch(`${base}/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'race@example.com', password }),
  });
  const responses = await Promise.all([signup('password-one'), signup('password-two')]);
  assert.deepEqual(responses.map(response => response.status).sort(), [201, 409]);
});
