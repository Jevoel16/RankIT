# Security

How RankIT covers each item of my security checklist. Paths are under `backend/` unless shown otherwise. To report a problem, see [SECURITY.md](../SECURITY.md).

| # | Item | How |
|---|---|---|
| 1 | Admin routes protected | `authorize()` in `middleware/authMiddleware.js` on every admin, audit, analytics and recovery route. Roles are exact: the superadmin only reaches `/api/recovery`. |
| 2 | Access control on the server | Every non-public router runs `authenticate`; the UI only hides what the server already refuses. |
| 3 | Per-user data scoping | `authorizeEventAssignment` limits tabulators to their assigned events; tabulators only list their own events. Public endpoints return names, ranks and placement points, never scores or deductions (`utils/publicRankings.js`). |
| 4 | Email verification | N/A: there's no email sign-up. Accounts come from Google (verified email required) or GitHub. |
| 5 | Password hashing | bcrypt, cost 12. |
| 6 | No tokens in localStorage | Session JWT in an httpOnly, SameSite=Lax cookie (Secure in production), scoped to `/api`. localStorage only caches `{ id, username, role }` for first paint, the last open tab and event, and the theme. Signing out or an ended session removes the ones tied to a user. `/privacy` lists every key; `PrivacyPage.test.jsx` fails if one is missing. |
| 7 | No secrets in the bundle | The frontend reads only `VITE_API_URL`. |
| 8 | `.env` out of git | `.gitignore` covers `.env`; `backend/.env.example` and `frontend-react/.env.example` hold placeholders. |
| 9 | No secrets or personal data in logs | Errors log `req.path` (no query string, so no OAuth codes). Audit metadata holds usernames and roles, not passwords or tokens. |
| 10 | No injection | Mongoose queries only. Body keys starting with `$` are rejected (`middleware/validate.js`); query values are type-checked; regex input is escaped. |
| 11 | Server-side validation | Zod schemas in `validation/schemas.js` on every write; unknown keys are dropped. |
| 12 | XSS and CSP | React escapes output; no `dangerouslySetInnerHTML`. CSP in `vercel.json` and Helmet; scripts only from `'self'`. |
| 13 | Upload validation | N/A: no uploads. |
| 14 | Webhook signatures | N/A: no webhooks. |
| 15 | Rate limits | `middleware/rateLimit.js`: all of `/api`, tighter on login, OAuth start/callback and password setup. In-memory per instance, so on Vercel it's a floor rather than a global cap. Password attempts are also counted per account in MongoDB, shared by every instance: 10 wrong ones per 15 minutes (`utils/passwordAttempts.js`). |
| 16 | Tight CORS | `config/cors.js`: the app and API share one origin, so production allows only same-origin requests plus the explicit `CORS_ORIGIN` list, with credentials. Local development with an empty list allows any origin for LAN devices. |
| 17 | No stack traces in production | Central handler in `utils/httpErrors.js` returns `{ message }` only and a generic 500. |
| 18 | Patched dependencies | `npm audit --audit-level=high` in CI for both packages. |
| 19 | Security scan before release | Run `/security-review` before each release and fix what it finds. |
| 20 | CSRF | SameSite=Lax cookie plus a required `X-Requested-With: RankIT` header on every unsafe request; a cross-site form can't set it and CORS blocks the preflight. |
| 21 | Security headers | `vercel.json`: CSP with `frame-ancestors 'none'`, HSTS, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`. Helmet sets the same when Express serves the app. |
| 22 | Session lifecycle | New token on every sign-in. 2-hour idle timeout with a refreshed token while active, 12-hour cap (`JWT_EXPIRES_IN`). Linking or unlinking Google or GitHub needs the password again. Admins see the Google email or GitHub username behind each account and can remove a link; for admin accounts only the superadmin can. Sign-out and password, role, status and linked-account changes bump `tokenVersion`, which revokes older tokens. The password-setup token is single-use and expires after 15 minutes. |
| 23 | No account enumeration | Unknown usernames are compared against a dummy bcrypt hash and get the same `401` as a wrong password. The pending sign-up redirect carries no username. |
| 24 | Access-control tests | `tests/roles.test.js`: every role-guarded route against every role and no session. `tests/api.test.js`: superadmin limits, admins on other admins, and one tabulator against another tabulator's event. |
| 25 | Limits | 100 KB request bodies; list caps (`utils/listLimit.js`); every query stops after 10 s (`config/db.js`); Vercel stops a function at 30 s. |
| 26 | Redirect and SSRF allowlists | OAuth redirects go to fixed paths; outbound requests go only to the hard-coded Google and GitHub URLs; the HTTPS redirect is built from `APP_URL`, not the `Host` header. |
| 27 | Secret scanning | gitleaks job in `.github/workflows/ci.yml` over the full history. A secret that was ever committed gets rotated, not just deleted. |
| 28 | Least privilege and minimum data | Stored per user: username, password hash, role, provider ids, Google email or GitHub login. Per contestant: name, number, scores and deductions; per score sheet or match: the judge's name. The Atlas user should only have readWrite on the RankIT database. |
| 29 | This file | Linked from the README. |
| 30 | Modern Web Guidance `security/` guides | Checked the sign-in and sign-up form guides on 2026-11-17. The sign-in form (`frontend-react/src/pages/LoginPage.jsx`) uses `autocomplete="username"` and `current-password`; password setup uses `new-password` with the username in the form so managers save the pair. Passkeys are not built: accounts already sign in through Google or GitHub. No user HTML is rendered, so the Trusted Types and HTML sanitizing guides don't apply. |

Config is checked at startup (`config/env.js`): the API refuses to start without `MONGODB_URI` and `JWT_SECRET`, and without `APP_URL` in production.
