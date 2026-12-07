# State machines

Each machine has one owner file with its transition table or function. Nothing else changes its status. Tests cover every allowed move and at least one rejected move.

## Event lifecycle

Owner: [`backend/utils/eventLifecycle.js`](../backend/utils/eventLifecycle.js) (table) and `changeEventStatus` in [`backend/controllers/eventController.js`](../backend/controllers/eventController.js) (side effects). Stored in `Event.eventStatus`.

| From | To | Event | What else happens |
|---|---|---|---|
| `scheduled` | `live` | admin opens scoring | |
| `scheduled` | `finalized` | admin ends the event | needs every judge's scores (sports: at least one result and no bracket match without one); freezes `finalResults`, sets `finalizedAt`, `finalizedBy` |
| `live` | `scheduled` | admin moves it back | |
| `live` | `finalized` | admin ends the event | same as above |
| `finalized` | `live` | admin reopens | clears `finalResults`, `finalizedAt`, `finalizedBy` |

Anything else (for example `finalized` → `scheduled`, or a status to itself) is rejected with `409`. Both `PATCH /api/events/:eventId/status` and the settings panel (`PATCH /api/admin/community-access/events/:eventId`) go through `changeEventStatus`. Create and update ignore `eventStatus`.

While `finalized`: no new scores, deductions, pairings, contestants or setup edits.

Rules that must stay true:
- A `finalized` event always has `finalizedAt` and its frozen results.
- Only a `finalized` event stamps "FINALIZED RESULTS" on the PDFs (`finalized` in `GET /api/scores/master/:eventId`).

Tests: `backend/tests/eventLifecycle.test.js` (table) and the "events, scores and deductions" block in `backend/tests/api.test.js` (endpoints).

`Event.status` (`locked`/`unlocked`) is not part of this machine. It caches whether enough judges have scored (`computeGatekeeperState`) and is recomputed after every score.

## User account

Owner: `isActive` in [`backend/models/User.js`](../backend/models/User.js) (server) and `accountStatus` in [`frontend-react/src/utils/roles.js`](../frontend-react/src/utils/roles.js) (UI). States are derived from `role`, `disabled` and whether a password is set.

| State | Meaning | Can sign in |
|---|---|---|
| `pending` | signed up with Google/GitHub, no role yet | no |
| `setup` | has a role, hasn't set a password | no |
| `active` | role and password set | yes |
| `disabled` | turned off by an admin | no |

| From | To | Event | Who |
|---|---|---|---|
| (none) | `pending` | first Google/GitHub sign-in | the person |
| `pending` | `active` | sets password, then gets a role | person, then admin |
| `setup` | `active` | sets password | the person |
| `pending`, `setup`, `active` | `disabled` | disable | admin |
| `disabled` | previous state | enable | admin |

Rejected: assigning a role to a disabled account (`409`). Role, status and password changes bump `tokenVersion`, which ends existing sessions.

Tests: `frontend-react/src/utils/roles.test.js`, "admin user management" in `backend/tests/api.test.js`.

## Async requests (frontend)

Owner: [`frontend-react/src/lib/asyncState.js`](../frontend-react/src/lib/asyncState.js). Used by `useEvents`, `useEventScores` and the public ranking polls. Each request carries a `key` (what the data belongs to, such as an event id).

| From | Event | To |
|---|---|---|
| any | `start(key)` | `loading` (keeps data only if the key is the same) |
| `loading`, `success`, `failed` | `resolve(key)` with the current key | `success` |
| `loading`, `success`, `failed` | `reject(key)` with the current key | `failed` (keeps last good data) |
| any | `reset` | `idle` |
| `idle` | `resolve` or `reject` | ignored |
| any | `resolve`/`reject` for another key | ignored (stale response) |

Poll ticks resolve in place without going through `loading`, so the page doesn't flash a skeleton every 10 seconds.

Tests: `frontend-react/src/lib/asyncState.test.js`.

## Set-password page

Owner: [`frontend-react/src/pages/SetupPasswordPage.jsx`](../frontend-react/src/pages/SetupPasswordPage.jsx).

| From | Event | To |
|---|---|---|
| `loading` | setup cookie valid | `form` (with username) |
| `loading` | setup cookie missing or expired | `expired` |
| `form` | password saved, no role yet | `done` |
| `form` | password saved, role assigned | leaves the page (full reload into the app) |

## Left as they are

Low risk, listed so nobody hunts for them:
- Grievance deductions: an append-only list on `Contestant`; there is no void step.
- Sports matches (`SportsMatch`): played vs unplayed is implied by scores and `playedAt`.
- Display rotation (`DisplayPage.jsx`): an index, a paused flag and the URL options.
- Small forms (`SportsMatchForm`, `AdminUsers` password reset, `AdminContestants`): a saving flag next to the form fields.
