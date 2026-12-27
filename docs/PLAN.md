# MingLing v1 build plan

Design source of truth: `docs/DESIGN.md` (all decisions are in section 10.2, the tradeoffs are in section 6).

Status: approved. No code written yet. Next: PR 1.

## How things work today

The repo holds only `docs/DESIGN.md` and this plan. There is no code, no CI, no `package.json`, no database. Nothing exists to plug into, so PR 1 creates the monorepo that every later PR builds on.

## Approaches considered

| Approach | How it works | Tradeoff |
|---|---|---|
| **A. Vertical slices (recommended)** | Follow the design milestones. Each milestone is shipped as a backend PR then a frontend PR, so every merge leaves something working and testable | Slightly more PRs, but each is small, reviewable, and you can see progress in the browser after the first web PR |
| B. Backend first | Build all API routes and tests, then the whole frontend | Fewer context switches, but nothing visible for a long time and frontend problems surface late |
| C. Frontend first with a mocked API | Build every screen against fake data, then the API | Fast to see, but the mock can drift from the real contract and the privacy rules (hidden location, hidden moments) are easy to get wrong |

Recommendation: **A**. It matches the milestones in design section 9.1 and keeps the first visible frontend at PR 2.

The domain `mingling.social` is already owned (Porkbun). PR 2 deploys to `app.mingling.social` and `api.mingling.social`, so the shared session cookie and real Google sign-in are tested for real in PR 4 instead of at the end. Everything else is developed on localhost.

## Working agreements

- Work on a branch and open a PR. Never commit directly to `main`
- CI (lint, typecheck, build, tests) must pass before a PR merges
- Commit messages: imperative subject under 50 characters, then short bullets that name the real function or file
- Never commit secrets or `.env` files. `.env.example` lists variable names only
- Migrations run only against the local compose database, the CI service container, and Railway through the pre-deploy step
- Every PR with a user-visible change adds bullets under `## [Unreleased]` in `CHANGELOG.md` (from PR 1b on). Releases follow design section 9.5

## PR list

Each PR has a mini ticket. Sizes are rough, not limits.

### PR 1: Monorepo skeleton, CI, database, health route
- **Problem:** nothing exists. Every later PR needs the workspace, CI and a database to run against
- **Done when:**
  - pnpm workspace with `apps/web` (placeholder), `apps/api`, `packages/shared`
  - root `package.json` with `"version": "0.0.0"`. The workspaces are private and have no `version`
  - `docker-compose.yml` with a `postgis/postgis` service, `.env.example` (names only, `POSTGRES_*` labelled local and CI only)
  - migration runner (numbered plain SQL files) and an empty first migration that enables PostGIS
  - Kysely connected to the compose database, and one PostGIS radius query (`ST_DWithin` on a `geography` column) run against it to prove Kysely handles it. If it does not, stop and reopen the database access decision
  - `GET /api/v1/health` returns `200 {status:"ok", version}` with the version read from the root `package.json`. All routes are mounted under `/api/v1`
  - GitHub Actions workflow with a `postgis/postgis` service container: install with frozen lockfile, lint, typecheck, build, test
  - the repo's `Dockerfile` for the API
- **Out of scope:** any real route, frontend UI, Railway deploy
- **Owner action:** in GitHub branch protection for `main`, turn on "Require a pull request before merging" and the required status checks (after the workflow has run once)

### PR 1b: Release tooling
- **Problem:** no version, no changelog and no repeatable way to cut a release
- **Done when:**
  - root `CHANGELOG.md` in Keep a Changelog format (just `## [Unreleased]` for now) and a short `README.md` that says what MingLing is and links `docs/` and `CHANGELOG.md`
  - `scripts/release.mjs` and `scripts/release/` adapted from `better-yt-tv`: `pnpm release minor|patch|<x.y.z>`, `pnpm release --dry-run`, `pnpm release:tag`. It edits `package.json` and `CHANGELOG.md`, prints the git commands and never runs `git add`, `commit`, `push` or `tag`
  - refusals: on `main`, a dirty tree, a detached HEAD, a version not greater than the latest tag, an empty `[Unreleased]`
  - a release moves the `[Unreleased]` bullets under `## [X.Y.Z] - YYYY-MM-DD` and leaves a fresh empty `[Unreleased]`
  - root dev dependency on vitest, a `test:scripts` script, and one CI step that runs it
  - `docs/RELEASING.md` with the procedure and the exact commands the owner runs
- **Out of scope:** the footer, the Sentry tag, GitHub Releases, automating the git commands, the first release (PR 2)
- **Tests:** each rule above, with a mutation check per rule (break the guarded line, see the test fail, restore). Before the first release, work one concrete example through the real `CHANGELOG.md` layout in a scratch copy. The earlier project's parser counted entries since a marker line and got that rule wrong, Keep a Changelog avoids counting entirely

### PR 2: Web skeleton and Railway deploy
- **Problem:** nothing is visible, and the Railway setup is unproven
- **Done when:**
  - Vite + React + TypeScript + Tailwind + shadcn/ui page deployed, showing the title and an "API is healthy" badge that calls `GET /api/v1/health` using `VITE_API_BASE_URL`
  - Railway project with `api` (Dockerfile), PostGIS Postgres and `web`, with `app.mingling.social` and `api.mingling.social` as custom domains, migrations run through the pre-deploy command, CORS set for `WEB_ORIGIN=https://app.mingling.social`
  - footer shows the app version (`vX.Y.Z`) by importing the root `package.json` `version`. Check that the built bundle holds only the version string, fall back to a Vite `define` if it does not
- **Out of scope:** auth, cookies
- **Checks:** confirm Railway pre-deploy command works for migrations, and which backup options your Railway plan gives
- **Owner action:** in Porkbun DNS, add the records Railway shows for `app.` and `api.`. Keep auto-renew and the registrar lock on for `mingling.social`
- **Release:** the PR adds `Added` bullets under `[Unreleased]` (health route with version, web page, version footer) so the release is not empty. The last commit is `Release v0.1.0` (run `pnpm release minor`, the first release bumps `0.0.0` to `0.1.0`), tagged after the deploy is healthy and `GET /api/v1/health` shows `0.1.0`

### PR 3a: Nightly database backups
- **Problem:** the production database has no backups, and PR 3b and PR 3c start storing accounts
- **Done when:**
  - `Dockerfile.backup` builds an image whose `pg_dump` is major 17
  - `ops/backup/backup.sh` dumps the database, encrypts the dump with age to a public key, uploads it to object storage with one `PutObject` call under `postgres/mingling-<UTC stamp>.dump.age`, pings healthchecks, and exits non zero on any failure
  - a CI job builds the image and runs a round trip into a scratch database: seed, back up, check the file is age encrypted, decrypt, restore, read the marker row back. A failure case must exit non zero and write no file
  - a Railway `backup` cron service runs nightly at 09:00 UTC on the private network
  - the bucket keeps each dump for about 37 days, and the backup key can only upload
  - `docs/BACKUPS.md` describes the job, the settings, the variable names, key rotation and the restore test
  - **Acceptance:** the owner downloads a real nightly dump, runs `ops/backup/restore-check.sh` into a throwaway local PostGIS container, and sees the migrations table in the restored database
- **Out of scope:** point in time recovery, backup of the Railway volume itself, restoring into Railway (a rehearsal in PR 14), automatic restore tests on a schedule

### PR 3: Auth backend
- **Problem:** nobody can sign in, and every later route needs a user and a session
- **Done when:**
  - `User` (including `google_sub`, `username` citext, `avatar_url`, `birthdate`, `pronouns`, `terms_accepted_at`, `last_moment_created_at`, `is_banned`), `Session` and `Tombstone` tables (migration)
  - `GET /api/v1/auth/google`, callback, `POST /api/v1/auth/logout`, `GET /api/v1/me`, `POST /api/v1/me/onboarding`, `PATCH /api/v1/me`
  - middleware order: session, banned, onboarding, general rate limit (about 120 requests per minute per session, built here, not in PR 13)
  - auth baselines from design 5.2: credentialed CORS to the exact `WEB_ORIGIN`, `Origin` check and JSON content type on mutations, single-use OAuth `state` that expires after 10 minutes, new session id at every login, 30 day idle and 90 day absolute expiry, 5 second external timeouts
  - onboarding: "onboarded" means `birthdate IS NOT NULL`. An under-18 submission writes `birthdate` only, deletes the sessions and returns `403 underage` in one transaction, and the next login is `403 underage` again. Tombstone check at login
  - test-only login route behind `NODE_ENV=test` and `ENABLE_TEST_LOGIN=true`, and the startup check that refuses to boot with the flag in production
  - cookie settings `HttpOnly; Secure; SameSite=Lax`, `COOKIE_DOMAIN` unset locally
- **Out of scope:** frontend, account deletion (PR 12), admin scripts (PR 13)
- **Tests:** banned gets `403` and a cleared session, `403 onboarding_required` gate, underage path (including a reset of `birthdate` leading back to onboarding), username uniqueness, onboarding rejects an unticked terms box, bad or reused OAuth `state`, Origin check, the real callback handler with a faked Google response, startup check

### PR 4: Auth frontend
- **Problem:** the backend has no UI
- **Done when:** React Router, `/login`, `/onboarding` (separate day/month/year selects, confirmation step, username prefill, pronouns, terms checkbox), `/suspended`, redirect logic driven by `GET /api/v1/me`, TanStack Query set up, signed-in shell with logout
- **Out of scope:** FAQ, Privacy and Terms page text (PR 14, placeholders only so links do not 404)
- **Tests:** Playwright sign in through the test login route and finish onboarding
- **Checks:** on the deployed app, real Google sign-in works through a production-redirect OAuth client (`https://api.mingling.social/api/v1/auth/google/callback`) and the session cookie set by `api.` is sent by `app.`. This is the first test of the shared cookie
- **Owner action:** create the Google OAuth client for the deployed redirect and add yourself as a test user
- **Release:** last commit is `Release v0.2.0`

### PR 5: Moments backend (create, categories, place check)
- **Problem:** moments cannot be created
- **Done when:**
  - `Category` (seeded with the 7 categories), `Moment` (including `cancelled_at`), `Moment_Attendees` tables, `GET /api/v1/categories`
  - `POST /api/v1/moments`: zod validation, place check via the `getPlaceDetails` interface and allowlist (called before the transaction), `location` from the server, start window, size ceilings (cozy 5, group 12, party 1000), host attendance row, all in one transaction
  - 1/hour limit as one atomic conditional `UPDATE` on `last_moment_created_at` inside the transaction, so parallel creates cannot both pass
  - `GET /api/v1/moments/:id` returning the explicit public, participant and cancelled response shapes from design 5.2 (the host sees the participant shape), never a raw row
  - fake Places client for tests
- **Out of scope:** nearby search, join, edit, delete
- **Tests:** `422 place_not_allowed`, `422 start_outside_window`, `429` on a second create, two parallel creates give one `201` and one `429`, and `429` still after deleting the first moment (delete is added in PR 11, add that case then)

### PR 6: Host form frontend
- **Problem:** hosts need a UI
- **Done when:** `/moments/new` with Places Autocomplete picker sending only `place_id`, category, time, duration presets, size, requirements (with the `byov` note), age and pronoun filters, venue-name hint, errors from section 5.7. Success lands on a minimal `/moments/:id` page that shows the participant shape for the host (no join, report or edit yet, PR 10 extends it)
- **Tests:** Playwright host happy path with the fake Places client and stubbed Maps
- **Release:** last commit is `Release v0.3.0`

### PR 7: Nearby search backend
- **Problem:** no way to find moments
- **Done when:** `GET /api/v1/moments` with radius cap 25, max 100, `truncated`, soonest-first, not-ended and not-cancelled only, eligibility filter (age and pronouns), banned hosts excluded, `approx_location` from the HMAC offset with `PIN_SECRET`, `distance_km` computed from `approx_location`, public response shape only; a dev-only seed script puts about 20 fake moments inside `LAUNCH_CENTER` and `LAUNCH_RADIUS_KM` and refuses to run when `NODE_ENV=production`; `LAUNCH_CENTER` and `LAUNCH_RADIUS_KM` live in `packages/shared`
- **Tests:** `location`, `place_id` and `place_address` absent (including error bodies), `distance_km` equals the distance to the approximate pin so queries from different centers cannot converge on the real point, ineligible moments absent, offset stable across calls and within 300 m, radius over 25 is `400`, ended and cancelled moments absent; the seed script exits with an error when `NODE_ENV=production`; every seeded moment lies within `LAUNCH_RADIUS_KM` of `LAUNCH_CENTER` (catches swapped latitude and longitude); the seeded moments come back from the nearby query

### PR 8: Map and list frontend
- **Problem:** the core screen
- **Done when:** `/` with Google map, approximate pins, list under the map (accessible equivalent), radius picker 1/5/10/25 default 5, browser geolocation, city/ZIP fallback through Places Autocomplete (the browser fetches only `location` of the picked place with the browser key, no API endpoint), search center in `localStorage` context, empty state, truncated hint, Maps failure falls back to the list
- **Checks:** map loads under 2 s on 4G throttling, usable at 360 px, keyboard operable, and a manual smoke test on a real iPhone (Safari) and a real Android phone (Chrome)
- **Release:** last commit is `Release v0.4.0`

### PR 9: Detail, join, leave, host removal backend
- **Problem:** moments cannot be joined
- **Done when:** `GET /api/v1/moments/:id` for every viewer shape (exact location, `place_id`, `place_address` and attendees only for participants), `POST` and `DELETE .../join` (leave deletes the attendance row, a user who left can rejoin, a removed user cannot), `DELETE .../attendees/:userId`, join transaction with `SELECT ... FOR UPDATE` and the size ceilings, eligibility checked only at join, ended and cancelled rules
- **Tests:** two simultaneous joins for the last seat give one `409 full`, `404` for ineligible, a joined user who changes pronouns keeps access, leave then rejoin works, `403 removed`, `409 host_cannot_leave`, `409 ended`

### PR 10: Detail page frontend
- **Problem:** no way to join in the UI
- **Done when:** `/moments/:id` (extends the minimal page from PR 6) with join (not optimistic), leave (optimistic), fully booked banner, exact location and attendee list after joining, host remove button, "This moment has ended" and "This moment was cancelled" pages, report buttons come in PR 13
- **Tests:** Playwright sign in, host, join happy path
- **Release:** last commit is `Release v0.5.0`

### PR 11: My Moments, edit, cancel
- **Problem:** hosts cannot manage moments
- **Done when:** `GET /api/v1/me/moments?tab=`, `PATCH` with the lock rules (only `description` stays editable after the first guest, `title`, category, place, time, duration and filters lock, flags only turn off, size only goes up, the lock lifts if everyone else leaves), `DELETE` that cancels (`cancelled_at`) when others joined and hard-deletes otherwise, `/my-moments` tabs, `/moments/:id/edit` with locked fields disabled
- **Tests:** `409 locked_after_join` (including `title` and category), byo flags only turn off, size only goes up, `409 cancelled` on edit, participants see the cancelled page and everyone else gets `404`, delete then create still hits the hourly limit

### PR 12: Settings and account deletion
- **Problem:** users cannot change their username or leave
- **Done when:** `/settings`, `DELETE /api/v1/me` with the type-delete dialog, hard delete cascade, tombstone for banned or underage
- **Tests:** deletion removes the user's data, tombstone blocks re-registering, hosted upcoming moments removed
- **Release:** last commit is `Release v0.6.0`

### PR 13: Safety
- **Problem:** no moderation
- **Done when:** report endpoints from an attendee list and from a moment page without joining (same-moment rule for the first, not the host's own moment for the second, no self-report, unique, 5/hour), `Report` table with snapshot and `notified_at`, the report is stored first and the Resend email to `ADMIN_EMAIL` is best-effort, admin scripts (`ban`, `unban`, `reset-birthdate`, `erase-user` writing `Tombstone.report_summary`, `cancel-moment`, `list-unsent-reports`) reusing the services, ban deletes sessions, Sentry set up with the `app_version` tag (the version from the root `package.json`) and the scrub including query strings, backups check
- **Tests:** report rules and both report paths, report stored when the email fails, ban script clears sessions and `403 banned` follows, unban restores access, cancel-moment hides the moment, birthdate reset
- **Release:** last commit is `Release v0.7.0`

### PR 14: Polish and launch
- **Problem:** not launchable yet
- **Done when:** FAQ with the 18+ typo answer, host rules and safety guidance, `/privacy` and `/terms` drafted from the design doc (including that `byov` is a label and hosts are responsible), the OAuth consent screen ready for production, Google daily quotas and a billing alert set, one backup restore into a new Railway service, Sentry and UptimeRobot configured, metric SQL query and the launch date saved in `docs/`, WCAG 2.2 AA pass, manual iPhone (Safari) and Android (Chrome) smoke test, launch checklist
- **Owner action:** provide the contact email (a free Porkbun forward such as `help@mingling.social` is suggested), decide on a legal review of the policy text, and decide who hosts the first moments and where the launch is promoted
- **Release:** last commit is `Release v0.8.0`

### PR 15: v1.0.0 launch release
- **Problem:** the public launch needs a version and a recorded launch date for the success metric
- **Done when:** the app is public, `pnpm release 1.0.0` has been run, `CHANGELOG.md` has `## [1.0.0] - <launch date>`, the PR is merged, and `v1.0.0` is tagged after the deploy is healthy
- **Out of scope:** any other change

## Testing plan, one test per hard rule

| Hard rule | Test (PR) |
|---|---|
| Exact location never sent before joining | Integration test over every response shape that includes a moment, asserts no `location`, no `place_id` and no `place_address` for non-participants, error bodies included (PR 7, 9) |
| Ineligible users never see a moment | `404` on detail and join, absent from the list (PR 7, 9) |
| Capacity cannot be exceeded | Two parallel joins for the last seat, one `409 full` (PR 9) |
| Banned users are locked out | `403` and cleared session, hidden moments (PR 3, 13) |
| Under-18 blocked and not retryable | `403 underage`, tombstone after deletion (PR 3, 12) |
| Edits lock after someone joins | `409 locked_after_join`, flags only off, size only up (PR 11) |
| 1 creation per hour including deleted | `429` after delete, and two parallel creates give one `429` (PR 5, 11) |
| Public places only | `422 place_not_allowed` when the fake Places client returns a private address (PR 5) |
| Test login cannot reach production | Startup check test (PR 3) |
| Account deletion honors data removal | Full cascade assertions (PR 12) |
| Radius cap and result cap | `400` over 25, `truncated` over 100 (PR 7) |
| Distance cannot reveal the exact point | `distance_km` equals the distance to the approximate pin (PR 7) |
| Joined users keep access, leavers can rejoin, removed users cannot | Pronoun change after joining, leave then rejoin, `403 removed` (PR 9) |
| Cancelled moments | Participants see the cancelled page, everyone else `404` (PR 11) |
| Bad public moments can be reported | Report a moment without joining it (PR 13) |
| Version has one source of truth | `GET /api/v1/health` returns the root `package.json` version (PR 1) |
| Release script is safe and correct | Refusals on `main`, dirty tree, detached HEAD, non-increasing version, empty `[Unreleased]`. Never runs a writing git command. `--dry-run` writes nothing. A release moves the bullets under the new heading (PR 1b) |
| Backups restore: CI round trip and a restore of a real nightly dump (PR 3a) | `ops/backup/round-trip.sh` in CI seeds, backs up, decrypts and restores, and the owner restores a real dump with `restore-check.sh` (PR 3a) |

CI runs everything on each PR. Locally, run only the tests for the files you changed.

## Risks and watch-items

- Kysely with PostGIS is unproven, PR 1 proves it before anything depends on it
- The shared cookie and the production OAuth redirect depend on `mingling.social`. Keep auto-renew and the registrar lock on, the renewal is $34.50 a year
- Places type names were verified, but the real response for a given place still depends on Google's data, so test a few real places by hand in PR 6
- Google production OAuth may need a privacy policy link, check early (PR 14 or earlier)
- Backups run on a separate image with `pg_dump` 17. A Postgres major upgrade must update `Dockerfile.backup` first, losing the age private key loses every backup, and the AWS key in Railway is long lived, so it is put only and rotated yearly
- Playwright runs Chromium only in CI, so iOS Safari and Android Chrome quirks are caught only by the manual smoke tests in PR 8 and PR 14
- The release scripts come from another project whose changelog format differs, so PR 1b rewrites the changelog handling and tests it on the real layout

## Open questions

- Domain timing: resolved. `mingling.social` is owned and used from PR 2
