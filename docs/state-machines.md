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

While `finalized`: no new scores, deductions, pairings or contestants, and no edits through `PUT /api/events/:id`. Renaming a contestant and reassigning the tabulator still go through (see [Known gaps](#known-gaps)).

An event can be deleted in any status. Its score sheets, sports matches and contestants go first and the event last, so a failed delete can be repeated.

Rules that must stay true:
- A `finalized` event always has `finalizedAt` and its frozen results.
- Only a `finalized` event stamps "FINALIZED RESULTS" on the PDFs (`finalized` in `GET /api/scores/master/:eventId`).

Tests: `backend/tests/eventLifecycle.test.js` (table), the "events, scores and deductions" block in `backend/tests/api.test.js` (endpoints) and `backend/tests/eventFlow.test.js` (setup to frozen results).

`Event.status` (`locked`/`unlocked`) is not part of this machine. It caches whether enough judges have scored (`computeGatekeeperState`) and is recomputed after every score.

## Sports bracket

Owner: [`backend/utils/sportsBracket.js`](../backend/utils/sportsBracket.js). The state is derived from an event's `SportsMatch` rows, so nothing extra is stored.

| State | Meaning |
|---|---|
| `pregame` | no pairings yet |
| `semifinals` | top-4 pairings exist |
| `finals` | both semifinals have a winner; the final and third-place match exist, neither is played |
| `placing` | the final or the third-place match has a result |

| From | To | Event | What else happens |
|---|---|---|---|
| `pregame` | `pregame` | pregame result | |
| `pregame` | `semifinals` | pairings generated | asking again returns the same pairings |
| `semifinals` | `semifinals` | first semifinal result, or its correction | |
| `semifinals` | `finals` | second semifinal result | creates the final and the third-place match |
| `finals` | `finals` | semifinal corrected | moves the right teams into both matches |
| `finals` | `placing` | final or third-place result | |
| `placing` | `placing` | the other result, a corrected final or third-place result, or a semifinal score with the same winner | |

Rejected with `400`: a pregame result once pairings exist, and a semifinal correction that changes the winner in `placing`.

Tests: `backend/tests/sportsBracket.test.js` (rules) and the sports block in `backend/tests/eventFlow.test.js` (endpoints).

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
| `pending` | `pending` | sets password, or an admin sets one, still has no role | the person or admin |
| `pending` | `setup` | gets a role before setting a password | admin |
| `pending` | `active` | gets a role after setting a password | admin |
| `setup` | `active` | sets password, or an admin sets one for them | the person or admin |
| `pending`, `setup`, `active` | `disabled` | disable | admin |
| `disabled` | previous state | enable | admin |
| any state, with a password | `active` as admin | promote (also enables the account) | superadmin |
| `disabled` admin | `active` | password reset (also enables the account) | superadmin |

Rejected: an admin assigning a role to a disabled account, and promoting an account that has no password (both `409`). Role, status and password changes bump `tokenVersion`, which ends existing sessions.

Tests: `frontend-react/src/utils/roles.test.js`, "admin user management" in `backend/tests/api.test.js`, `backend/tests/signIn.test.js` (who can sign in, and when open sessions end).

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
- A single match (`SportsMatch`): unplayed until `winnerContestantId` is set, together with both scores and `playedAt`. The bracket as a whole is its own machine, see [Sports bracket](#sports-bracket).
- Display rotation (`DisplayPage.jsx`): an index, a paused flag and the URL options.
- Small forms (`SportsMatchForm`, `AdminUsers` password reset, `AdminContestants`): a saving flag next to the form fields.
- Admin panels that load a list once (`AnalyticsPanel`, `AuditTrailPanel`, `UserDirectoryPanel`, `RecoveryPanel`, `AdminUsers`, the community access settings): `null` data means loading, with an `error` string next to it.

## Known gaps

Found when the machines were rechecked on 2026-12-22. Each one lets a combination happen that shouldn't.

| Machine | Where | State it's spread over | What can go wrong | Risk |
|---|---|---|---|---|
| Event lifecycle | `changeEventStatus` in `backend/controllers/eventController.js` | `eventStatus`, `finalResults`, `finalizedAt` | Two admins changing the status at the same moment both pass the check, so an event can be `scheduled` with frozen results. | Low: needs two requests at once |
| Event lifecycle | `updateContestant` in `backend/controllers/contestantController.js` | `eventStatus` | A contestant can be renamed after the event ends, so the master report shows a different name than the frozen results. | Medium |
| Browser session | `frontend-react/src/hooks/useAuth.js` | `user`, `sessionChecked` | Signing in while the first `/users/me` check is still running: a late `401` clears the new session on screen. The cookie stays valid, so a reload fixes it. | Low |
