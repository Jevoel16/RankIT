# API

Every route lives under `/api` on the same origin as the app. The session is an httpOnly cookie (`rankit_session`) set by sign-in, so browser requests send it automatically.

Conventions:
- `POST`, `PUT`, `PATCH` and `DELETE` need the header `X-Requested-With: RankIT` (CSRF guard); without it the API answers `403`.
- Bodies are JSON, at most 100 KB, validated with Zod. Unknown fields are dropped.
- Errors always look like `{ "message": "..." }`, with the status code carrying the type (`400` bad input, `401` not signed in, `403` wrong role, `404`, `409` conflict, `429` rate limited, `503` database down).
- List endpoints take `?limit` and `?skip` and return at most the cap shown.
- Roles: `admin`, `tabulator`, `grievance`, `superadmin`, and `pending` (signed up, no role yet).

IDs in the examples are shortened to `6650…`.

## Health

### `GET /api`
No auth. `200 { "message": "RankIT API is running" }`

### `GET /api/health`
No auth. Pings the database.
`200 { "status": "ok", "database": "up" }` or `503 { "message": "Database is unavailable. Please try again shortly." }`

## Sign-in and session

### `POST /api/users/login`
Rate limited. Request `{ "username": "mark", "password": "correct-horse-1" }`
`200 { "user": { "id": "6650…", "username": "mark", "role": "admin" } }` and sets the session cookie. Unknown usernames and wrong passwords both get `401 { "message": "Invalid credentials." }`. `429` after 5 wrong passwords from one address, or 10 for one account from any address, within 15 minutes.

### `POST /api/users/logout`
Revokes the current token (bumps `tokenVersion`, which also ends the user's other sessions) and clears the cookie.
`200 { "message": "Signed out." }`

### `GET /api/users/me`
`200 { "user": { "id": "6650…", "username": "mark", "role": "admin" } }`. Sessions expire after 2 hours idle and 12 hours at most; active requests get a refreshed cookie.

### `GET /api/auth/providers`
No auth, works while the database is down. `200 { "providers": [{ "id": "google", "label": "Google" }, { "id": "github", "label": "GitHub" }] }` (only providers with credentials set).

### `GET /api/auth/:provider/start`
Browser redirect to Google or GitHub with state and PKCE.

### `GET /api/auth/:provider/callback`
Provider redirect target. Ends in a redirect: `/setup-password` (first sign-in), `/login?oauth=pending` (no role yet), `/login` (signed in) or `/login?oauth_error=<code>`. Linking ends at `/?oauth=linked` or `/?oauth_error=<code>`.

### `GET /api/auth/setup`
Needs the short-lived setup cookie from the callback. `200 { "username": "ana.cruz" }`

### `POST /api/auth/setup-password`
Request `{ "password": "a-long-pass", "confirmPassword": "a-long-pass" }`
`200 { "status": "pending", "username": "ana.cruz" }`, or `200 { "status": "active", "user": { "id": "6650…", "username": "ana.cruz", "role": "tabulator" } }` with a session cookie when a role is already assigned.

### `GET /api/auth/links`
Signed in. `200 { "hasPassword": true, "providers": [{ "id": "github", "label": "GitHub", "linked": true, "account": "ana-c" }] }`

### `POST /api/auth/:provider/link`
Signed in. Request `{ "password": "correct-horse-1" }`. `200 { "url": "https://github.com/login/oauth/authorize?…" }`, the page to open next. `403` for a wrong password, `409` if that provider is already linked, `429` after 10 wrong passwords in 15 minutes. Finishing the link ends the user's other sessions.

### `DELETE /api/auth/:provider/link`
Signed in. Request `{ "password": "correct-horse-1" }`. `200 { "message": "Unlinked." }` and ends the user's other sessions. `403` for a wrong password, `404` if it isn't linked, `429` as above.

## Users (admin)

### `GET /api/users`
Cap 500. `200 [{ "_id": "6650…", "username": "al", "role": "tabulator", "disabled": false, "hasPassword": true, "providers": ["google"], "accounts": { "google": "al@example.com" }, "createdAt": "…", "updatedAt": "…" }]` (never the superadmin). `accounts` holds the verified Google email or GitHub username.

### `PATCH /api/users/:id/role`
Request `{ "role": "tabulator" }` (`tabulator`, `grievance` or `admin`). `200` with the user as above. `409` if the account is disabled.

### `PATCH /api/users/:id/status`
Request `{ "disabled": true }`. `200` with the user. Revokes the user's sessions.

### `PUT /api/users/:id/password`
Request `{ "password": "new-pass-123" }`. `200` with the user. Revokes the user's sessions.

### `DELETE /api/users/:id/links/:provider`
Unlinks Google or GitHub from the account. `200` with the user. Revokes the user's sessions. `404` if it isn't linked, `409` for a disabled account or one without a password.

### `DELETE /api/users/:id`
`200 { "message": "User deleted." }`. Admins can't change other admins, the superadmin or themselves (`403`/`400`).

## Recovery (superadmin)

### `GET /api/recovery/accounts`
`200` list of users (same shape as `GET /api/users`).

### `PATCH /api/recovery/:id/promote`
`200` with the promoted user (`role: "admin"`).

### `DELETE /api/recovery/:id/links/:provider`
Admins only as targets. Same as `DELETE /api/users/:id/links/:provider`.

### `PUT /api/recovery/:id/password`
Admins only as targets. Request `{ "password": "new-pass-123" }`. `200` with the user.

## Events

### `GET /api/events`
Admin, tabulator, grievance. Tabulators only see events assigned to them. Cap 500.
`200 [{ "_id": "6650…", "name": "Ms. Intrams", "category": "Special Events Category", "scoringMode": "criteria", "criteria": [{ "label": "Beauty", "weight": 100, "maxScore": 50 }], "requiredTalliers": 3, "eventStatus": "live", "communityVisible": true, "tabulatorId": { "_id": "6650…", "username": "al", "role": "tabulator" } }]`

### `POST /api/events`
Admin. Request `{ "name": "Ms. Intrams", "category": "Special Events Category", "scoringMode": "criteria", "requiredTalliers": 3, "criteria": [{ "label": "Beauty", "weight": 100, "maxScore": 50 }], "tabulatorId": "6650…" }`
`201` with the event. New events start `scheduled`; `eventStatus` in the body is ignored.

### `GET /api/events/:id`
`200` with one event.

### `PUT /api/events/:id`
Admin. Any create field. `200` with the event. `409` once the event is finalized.

### `DELETE /api/events/:id`
Admin, in any status. Also deletes the event's score sheets, sports matches and contestants with their deductions; audit entries stay. `200 { "message": "Event deleted successfully.", "deleted": { "scoreSheets": 6, "sportsMatches": 0, "contestants": 3 } }`. If it fails partway the event is kept, so send the request again to finish.

### `GET /api/events/:id/unlock-status`
`200 { "eventId": "6650…", "requiredTalliers": 3, "currentTallies": 2, "status": "locked", "unlocked": false }` (how many judges have scores in).

### `PATCH /api/events/:eventId/status`
Admin. Request `{ "eventStatus": "finalized" }`. Moves follow [the lifecycle table](state-machines.md#event-lifecycle).
`200 { "message": "Event status updated to finalized", "event": { "_id": "6650…", "name": "Ms. Intrams", "eventStatus": "finalized", "finalizedAt": "…", "finalResults": [{ "rank": 1, "contestantName": "Ana", "averageScore": 45.5, "totalDeductions": 1, "finalScore": 44.5 }] } }`
`400` when not every judge is in; `409` for a move the table doesn't allow.

## Contestants

### `GET /api/contestants?eventId=6650…`
Admin, or a tabulator/grievance officer allowed on the event. `200 [{ "_id": "6650…", "name": "Ana", "contestantNumber": 1, "eventId": "6650…", "grievances": [] }]`

### `POST /api/contestants`
Admin. Request `{ "name": "Ana", "eventId": "6650…", "contestantNumber": 1 }`. `201` with the contestant. `409` for a duplicate number or a finalized event.

### `POST /api/contestants/bulk`
Admin. Request `{ "eventId": "6650…", "contestants": [{ "name": "Ana", "contestantNumber": 1 }] }` (up to 500). `201 { "createdCount": 1, "contestants": [ … ] }`

### `PATCH /api/contestants/:id`
Admin. Request `{ "name": "Ana Cruz" }`. `200` with the contestant.

### `PATCH /api/contestants/:id/deduct`
Grievance. Request `{ "deductionPoints": 2, "reason": "Late entrance" }`. `200` with the contestant and its new `grievances` entry. `403` on a finalized event.

## Scores

### `POST /api/scores/record`
The event's tabulator. Criteria events: `{ "eventId": "6650…", "contestantId": "6650…", "physicalJudgeName": "Judge A", "scores": [{ "criteriaName": "Beauty", "value": 45 }] }`. Sports events send `contestantScores`, `sportsStage` and `sportsMatchNumber` instead.
`201 { "message": "Offline score recorded.", "record": { … }, "unlockState": { … }, "rankings": [ … ] }`. `400` if a value is outside 0 to its `maxScore` (sports set scores only need to be 0 or more), or if a sports result breaks the [bracket rules](state-machines.md#sports-bracket), `409` if that judge already scored that contestant, `403` for someone else's event or a finalized one.
The sheet's `totalScore` is weighted, out of 100: each criterion counts as `value / maxScore × weight`.

### `GET /api/scores/event/:id`
`200 { "eventId": "6650…", "eventName": "Ms. Intrams", "criteria": [ … ], "requiredTalliers": 3, "unlockState": { … }, "records": [{ "contestantName": "Ana", "physicalJudgeName": "Judge A", "totalScore": 90, "submittedAt": "…" }], "rankings": [ … ] }` (sports events add `sports.standings`, `sports.bracket`, `sports.topFour`).

### `GET /api/scores/master/:eventId`
Report data for the PDFs. `200 { "eventName": "Ms. Intrams", "category": "…", "criteria": [ … ], "finalized": true, "requiredTalliers": 3, "completedTalliers": 3, "rows": [ … ] }`. `finalized` is true only after a real finalization.

### `POST /api/scores/sports/:eventId/top4-pairings`
Admin or the event's tabulator. `201` with the generated semifinal pairings, or `200` with the existing ones if they were already made. `403` on a finalized event.

## Rankings

### `GET /api/rankings/category/:categoryName`
Signed in staff. `200 { "category": "Special Events Category", "count": 5, "rankings": [ … ], "calculatedAt": "…" }`

### `GET /api/rankings/overall`
`200 { "count": 8, "weightedPointsByRank": { "1": 10, "2": 7, "3": 5, "4": 3, "5": 2, "6": 1, "7": 0 }, "rankings": [ … ], "calculatedAt": "…" }`

## Public (no auth)

These return names, ranks and placement points only. Scores, deductions and match results need a staff sign-in; the allowed fields are in `backend/utils/publicRankings.js`. Events an admin has hidden are left out of all three, so public totals can differ from the staff standings.

### `GET /api/public/leaderboard?eventId=6650…`
`200 { "noActiveEvent": false, "events": [{ "eventId": "6650…", "eventName": "Ms. Intrams", "displayStatus": "In-progress" }], "event": { … }, "leaderboard": [{ "contestantId": "6650…", "contestantNumber": 1, "contestantName": "Ana", "liveRank": 1 }], "winners": [], "latestUpdate": { … }, "rankingAccess": { "categoryRankingsEnabled": true, "overallRankingsEnabled": false }, "lastUpdatedAt": "…" }`. With nothing visible: `{ "noActiveEvent": true, "message": "Stay tuned for the next event.", … }`.

### `GET /api/public/rankings/category/:categoryName`
The staff category rankings without scores or deductions. `403` while an admin hides them.

### `GET /api/public/overall-leaderboard`
The staff overall rankings without scores or deductions. `403` while hidden.

## Assignments

### `GET /api/assignments/users?role=tabulator`
Admin or tabulator. `200 [{ "_id": "6650…", "username": "al", "role": "tabulator" }]`

### `PUT /api/assignments/events/:eventId/tabulator`
Admin. Request `{ "tabulatorId": "6650…" }` (or `null`). `200` with the event.

## Admin

### `GET /api/admin/community-access`
`200 { "settings": { "categoryRankingsEnabled": true, "overallRankingsEnabled": false }, "events": [{ "_id": "6650…", "name": "Ms. Intrams", "category": "…", "eventStatus": "live", "communityVisible": true }] }`

### `PATCH /api/admin/community-access`
Request `{ "overallRankingsEnabled": true }`. `200 { "message": "Community ranking access updated.", "settings": { … } }`

### `PATCH /api/admin/community-access/events/:eventId`
Request `{ "communityVisible": false }` or `{ "eventStatus": "finalized" }`. Status changes run the same lifecycle as `PATCH /api/events/:eventId/status`.
`200 { "message": "Community event access updated.", "event": { "_id": "6650…", "name": "Ms. Intrams", "eventStatus": "finalized", "communityVisible": true } }`

### `GET /api/admin/backup`
Downloads `rankit_backup_<date>.json`: `{ "exportedAt": "…", "collections": { "events": [ … ], "contestants": [ … ], "scores": [ … ], "sportsMatches": [ … ], "communityAccess": [ … ], "users": [ … ], "audits": [ … ], "computedRankings": { … } } }`. User password hashes are left out.

### `POST /api/admin/log-pdf-download`
Request `{ "reportType": "master", "eventId": "6650…" }`. `200 { "message": "Download logged" }`

## Audit trail and analytics (admin)

### `GET /api/audits?eventId=6650…`
Newest first, cap 1000 (default 500). `200 [{ "_id": "6650…", "action": "EVENT_FINALIZED", "actorId": { "username": "mark", "role": "admin" }, "metadata": { … }, "createdAt": "…" }]`

### `GET /api/audits/:id`
`200` with one entry.

### `GET /api/analytics/overview`
`200 { "totals": { "users": 12, "approvedUsers": 9, "pendingUsers": 2, "rejectedUsers": 1, "events": 6, "contestants": 40, "tallies": 120, "audits": 800 }, "usersByRole": [ … ], "talliesByEvent": [ … ], "talliesByContestant": [ … ], "talliesByCollege": [ … ] }`
