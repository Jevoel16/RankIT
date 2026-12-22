# Decisions

Short notes on choices that aren't obvious from the code. Newest at the bottom.

## Accounts only through Google or GitHub
- **Problem:** schools hand out shared logins, and a sign-up form invites spam accounts.
- **Options:** open sign-up with email verification; admin-created accounts; OAuth only.
- **Choice:** OAuth only, then the person sets a password and waits for an admin to assign a role.
- **Trade-off:** someone without a Google or GitHub account can't join. There's also no email to send, so no SMTP setup or verification flow.

## No demo account
- **Problem:** the hireability checklist asks for a seeded demo login on the sign-in page.
- **Options:** a read-only viewer role on production; a seeded demo database; skip it.
- **Choice:** skip it. The public leaderboard (`/`) and the projector view (`/display`) show the product without signing in, and the README has screenshots of every console.
- **Trade-off:** a reviewer can't click through the admin console themselves. A viewer role would need server-side write blocking on every route, and seeders never run against production.

## MongoDB on Atlas
- **Problem:** scores, criteria and sports brackets have different shapes per event type.
- **Options:** MySQL with JSON columns; MongoDB.
- **Choice:** MongoDB with Mongoose, hosted on Atlas.
- **Trade-off:** rankings are aggregation pipelines instead of SQL, and there are no foreign keys, so the app checks that contestants belong to the event.

## Controllers are the service layer
- **Problem:** my usual structure is routes → services → data layer.
- **Options:** add a `services/` folder; keep logic in controllers.
- **Choice:** routes stay thin (auth, validation, then one controller call) and controllers hold the logic. A separate layer would mostly forward calls.
- **Trade-off:** shared logic, like `changeEventStatus`, is exported from a controller. If a controller grows past one job, it gets split then.

## One Vercel project for the app and the API
- **Problem:** separate frontend and API deploys need CORS and cross-site cookies.
- **Choice:** the root `vercel.json` builds the SPA and serves Express from `api/index.js` on the same domain.
- **Trade-off:** the API runs as one serverless function with cold starts, and in-memory rate limits apply per instance.

## Sign-out ends every session
- **Problem:** clearing the cookie on sign-out leaves a copied token valid until it expires.
- **Options:** a token denylist in the database; bump the user's `tokenVersion`.
- **Choice:** bump `tokenVersion`, which the auth middleware already checks for password and role changes.
- **Trade-off:** signing out on one device signs you out everywhere. Staff usually use one device per event, so that's acceptable.

## Ending an event needs every judge
- **Problem:** the settings panel could mark an event ended without computing final results, and the PDFs called events "finalized" once enough judges were in.
- **Choice:** one transition table for `eventStatus`; ending always freezes results and needs every required judge's scores. Sports events, which record matches instead of score sheets, need at least one result and no bracket match left without one. See [state-machines.md](state-machines.md#event-lifecycle).
- **Trade-off:** an admin who is missing a judge must lower "required judges" before ending the event.

## No footer on the projector view
- **Problem:** every page gets the standard footer, but `/display` runs full screen on a projector.
- **Choice:** `/display` has no footer. Every page in the normal app shell has it.
- **Trade-off:** the credit isn't on the projector screen. It's on the public page the QR code points to.

## Score sheets store the weighted total
- **Problem:** criteria had a weight that had to add up to 100%, but totals were the raw sum of the values, so the weights changed nothing.
- **Options:** weight scores when rankings are read; store the weighted total on each sheet.
- **Choice:** each sheet stores `totalScore` out of 100 (`value / maxScore × weight` per criterion, in `backend/utils/scoring.js`). Editing an event's criteria recomputes its sheets. `npm run recompute:totals` fixes sheets saved before this.
- **Trade-off:** a stored total can go stale if a sheet is changed outside the API, so every write path goes through `weightedTotal`.

## One ranking rule for every view
- **Problem:** the live board, public page, frozen results and master report each had their own ranking code. The report ranked by the sum of sheets and numbered rows 1, 2, 3, so it could disagree with the live board when judges were missing or scores tied.
- **Choice:** `buildRankings` in `backend/utils/eventStandings.js` is the only per-event ranking. It uses the average sheet total minus deductions and competition ranking (1, 1, 3), like category and overall standings. Tied places get the same points.
- **Trade-off:** a tie now shares a place on the printed report instead of being split by contestant number.

## Password attempts are counted per account
- **Problem:** the login limit counted attempts per address, in the memory of each server instance. Guesses spread over many addresses never reached it.
- **Options:** lock the account after some failures; a CAPTCHA; a shared count per account.
- **Choice:** count attempts per account in MongoDB, 10 wrong ones per 15 minutes. A browser that has signed in to the account before gets its own count through a signed `rankit_device` cookie that lasts 30 days, enough to cover the weeks between school events.
- **Trade-off:** someone guessing on purpose can block password sign-in from new browsers for 15 minutes. The owner can still use a browser they signed in on, or Google or GitHub.

## Deleting an event deletes its records in order
- **Problem:** deleting an event left its contestants, score sheets and sports matches behind, and analytics still counted them.
- **Options:** a MongoDB transaction; ordered deletes that can be repeated.
- **Choice:** ordered deletes, with the event last. Transactions need a replica set: Atlas is one, but a local MongoDB and the test database are standalone.
- **Trade-off:** a failure partway can leave an event without its scores until an admin deletes it again. The audit trail records what was already deleted.
