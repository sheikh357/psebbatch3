# NodeApp

A private signup and login demo with a SQLite database. This is not a production authentication system: it does not provide password reset, email verification, or production-grade account protections.

## Run locally

Install Node.js 22.13 or newer, then:

```bash
npm install
npm start
```

Open `http://127.0.0.1:3000`. Use test credentials only. The SQLite database is stored in `data/app.sqlite` and is not committed to Git. Back it up if you need to preserve accounts. Run tests with `npm test`.

The server binds to `127.0.0.1` by default. `PORT` and `HOST` can override the address. Do not expose this demo over public HTTP: passwords and session cookies would be transmitted unencrypted. For HTTPS deployments, terminate TLS at a trusted reverse proxy and set `SECURE_COOKIES=true`; further security work is required before public use.

## API

- `POST /signup`: JSON `{ "email": "...", "password": "..." }`; creates an account.
- `POST /login`: same JSON; creates an HTTP-only session cookie.
- `GET /api/me`: returns the signed-in email, or 401.
- `POST /logout`: JSON `{}`; invalidates the session.

Users and sessions persist across restarts. Login and signup are rate-limited per process for this demo.
