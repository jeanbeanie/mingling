# MingLing : Design Doc
JeanBeanie · 12-21-2026 · Updated 12-23-2026 · Status: Ready for review

## 1. Overview
### 1.1 Summary
An app that lets users create and find social moments located near them.
### 1.2 Background / Context
There are event joining/creation apps like Meetup, however I want to create something that focuses more on quick, casual, "pop up" moments that are conveniently close to the user, rather than organized meetings.
### 1.3 Problem Statement
Finding casual events nearby that are free to attend can be difficult to find online, and nearly impossible to find if they're impromptu. This app makes it easy to start or join a local casual social event without too much planning.
## 2. Goals
### 2.1 Goals
What v1 must achieve, one bullet each.
- A signed-in user can see moments within a set radius on a map
- A user can host a moment at a public place in under 2 minutes
- A user can join a moment and then see its exact location
- Unsafe users can be reported and banned
- A user can delete their own account and data
### 2.2 Non-Goals
What you are deliberately NOT doing yet, so nobody (including your AI agents) builds it.
- in app chat
- notification system (email or push), including telling attendees when a moment changes or is deleted
- payments, event tickets
- friend lists
- recurring events
- native mobile app
- public user profile pages
- admin UI or appeal UI (admin actions are scripts, appeals are by email)
- ID-based age verification (18+ is self-attested)
- restricting hosting to the launch area (the launch area is only measured)
### 2.3 Success Metrics
How you'll know it worked, with real numbers where possible.
- Within 30 days after the public launch date, in the launch area (see 5.8): at least 10 moments hosted and 25 joins. The launch date is written down in `docs/` on the day the app opens to the public.
  - A "join" is a non-host, non-removed attendee. The host's own attendance row does not count.
  - At least 5 of the 10 moments are hosted by accounts other than the developer's and the seed script's.
  - A moment counts as hosted even if nobody joins it, and even if it is cancelled later. Moments that were hard-deleted cannot be counted.
  - It measures creation (`created_at`), not whether the event took place. Moments hosted by banned users are excluded.
  - Measured by one SQL query run by the developer, kept in `docs/`. No analytics tool in v1.
## 3. Users & Requirements
### 3.1 Target Users
Users who are looking for an open social event, located near them, to join within 24 hours.
Users who want to create an open social event and have people join within 24 hours.
### 3.2 User Stories
As a person looking for something to do and people to meet, I want to join a low stakes social event in my area.
As a person that plays a certain sport, I want to openly invite people in my neighborhood to join my game.
As a person that plans impromptu picnics in the local park, I want to elevate my next one to a neighborhood potluck.
As a remote tech worker, I want to quickly find a techie neighbor to body double with for the rest of my work day.
### 3.3 Functional Requirements
The user-visible things the system must do.
- Sign in / sign out with Google OAuth. First login goes through onboarding: birthdate (18+ check), username, optional pronouns, and a required "I'm 18 or older and I agree to the Terms and Privacy Policy" checkbox
- Map view of active moments nearby (approximate pins), with the same moments in a list below the map
- City / ZIP search when location permission is denied
- Moment detail page: title, category, time, size, requirements, attendee count
- Host a moment: pick a public place, category, start time, duration, size, requirements, optional age and pronoun filters
- Edit, cancel or delete your own moment (some fields lock once someone else joins, see 5.2)
- Join / leave a moment; exact location and attendee list shown only after joining
- Host can remove an attendee
- "My Moments" page: Hosting, Joined and Past tabs
- Settings page: change username, delete account
- Report a user (from a moment's attendee list) or report a moment (from its detail page, without joining)
- Expired and cancelled moments disappear from the map automatically
- FAQ, Privacy Policy and Terms pages
### 3.4 Non-Functional Requirements
Performance, limits, privacy, accessibility and availability, with real numbers.
- Moment sizes are a vibe label the host picks. Only the maximum is enforced: cozy max 5, group max 12, party max 1000 (a technical ceiling that keeps attendee list responses bounded, not a product limit). The host counts as one attendee. Ranges shown to users (cozy ≤5, group ~5–12, party 12+) are descriptive and may overlap on purpose. Display a "fully booked" banner when max capacity is hit
- Map with nearby moments loads in under 2s on 4G
- Search radius capped at 25 km (picker offers 1, 5, 10, 25 km, default 5 km); max 100 moments per request
- Exact location and place address never sent to the client until the user has joined
- Moment creation rate limited to 1/hour per user, counted whether or not the moment is later deleted
- Ended and cancelled moments are kept indefinitely and are visible only to the host and attendees
- A user can delete their account at any time, see 7.3 for what is removed
- WCAG 2.2 AA; works on 360px wide phones and up
### 3.5 Constraints
Fixed limits: budget, deadlines, existing code or templates, required tools.
- Solo developer, built with AI agents + my review
- Stay inside Google Maps/Places free monthly caps
- Hosting budget: $0–10/month for v1
## 4. Proposed Solution
### 4.1 High Level Approach
A mobile-first web app with a separate REST API. The frontend shows a map of nearby moments; the API stores moments in Postgres with PostGIS and answers "what's near me" with a geo query. Exact locations stay on the server until a user joins. The API returns only an approximate pin (a stable offset of up to 300 m) until then.
### 4.2 Tech Stack
Languages, frameworks, libraries and hosting, with a few words on why.
- Repo: pnpm workspace monorepo: `apps/web`, `apps/api`, `packages/shared` (zod schemas, types, constants). The shared package lets the form and the server validate with the same rules
- Frontend: React + Vite + TypeScript, React Router, TanStack Query, React Hook Form + zod, Tailwind + shadcn/ui
- Backend: Node + Express + TypeScript, zod for validation
- Database: Postgres + PostGIS (built-in radius queries), accessed with `pg` + Kysely (typed SQL, raw SQL for PostGIS) and numbered plain SQL migrations. Not Prisma: no native `geography` support
- Auth: Google OAuth (server-side redirect flow), Postgres-backed sessions
- Maps: Google Maps JS API + Places API (New)
- Email: Resend (report notifications)
- Hosting: Railway
- Errors and uptime: Sentry, UptimeRobot
### 4.3 Architecture Diagram
Main components and how they connect. Add a picture only if it helps.
React/Vite with map data -> fetch data Express -> Express grabs from Postgres db -> sends data to frontend

```mermaid
flowchart LR
  Web["web (static React app)"] -->|"JSON + session cookie"| API["api (Express)"]
  API --> DB[("Postgres + PostGIS")]
  API -->|"Place Details (server key)"| Places["Google Places"]
  API -->|"report email"| Resend
  Web -->|"Maps JS + Autocomplete (browser key)"| Places
  Web -->|"OAuth redirect"| API
  API -->|"OAuth code exchange"| Google["Google OAuth"]
```
### 4.4 Components / Modules
Each major piece and its one responsibility.
- Map view: shows nearby moment pins and the list under it
- Moment form: create/edit, place picker
- Moment page: details, join/leave, attendee list, report
- Auth module: OAuth login, session, onboarding (18+ and terms)
- Moments API: CRUD + nearby search
- Attendance API: join/leave, host removal, attendee counts
- Moderation: reports, ban flag, admin scripts
- Settings: username, account deletion
### 4.5 User Flow
The user's journey step by step, from first screen to finished result.
- open app -> sign in with Google -> onboarding (birthdate, username, optional pronouns, terms checkbox) -> see map with moments nearby pinned near approx locations, nearby moments displayed in a list below the map -> tap moment pin or item from list -> view details and hit join button -> see exact location
- open app -> click Host New Moment -> pick a public place, fill in details about requirements and event size -> click Publish Moment (working title) -> see Moment page with details and number of attendees

## 5. Detailed Design
### 5.1 Data Model / Schemas

Fields without a specified type, nullability, or constraint are left open for implementation. Every `id` column is a `uuid` with `DEFAULT gen_random_uuid()`, so ids cannot be guessed or counted.

#### `User`

| Field | Type | Constraints / notes |
|---|---|---|
| `id` | — | Primary identifier |
| `created_at` | — | |
| `email` | — | `NOT NULL`. Used by admin scripts, never shown to other users |
| `google_sub` | `text` | `NOT NULL`, `UNIQUE`. Google account ID, the login key. Never match users by email |
| `username` | `citext` | `NULL` until onboarding is done, then unique (case-insensitive). 3 to 24 characters from `[A-Za-z0-9_.-]`. Editable via `PATCH /api/v1/me` |
| `avatar_url` | — | Nullable; validate character length and require an HTTPS URL (format from OAuth provider) |
| `is_banned` | `boolean` | `NOT NULL`, `DEFAULT false` |
| `birthdate` | `date` | `NULL` until onboarding is done. Write-once from the user's side. Under 18 is derived from this column, there is no separate flag. A user is "onboarded" when `birthdate IS NOT NULL`. An admin script can reset it to `NULL` (wrong year typo), after which the user goes through onboarding again |
| `pronouns` | `text[]` | `NOT NULL`, `DEFAULT {}`; allowed values: `"she/her"`, `"he/him"`, `"they/them"` |
| `terms_accepted_at` | `timestamptz` | `NULL` until onboarding is done. Set in the same transaction as `birthdate`. A record of when the user agreed, not a gate |
| `last_moment_created_at` | `timestamptz` | Nullable. Updated by one atomic conditional statement inside the create-moment transaction (see 5.2). Drives the 1/hour limit, so deleted and cancelled moments still count |

#### `Session`

| Field | Type | Constraints / notes |
|---|---|---|
| `id` | — | Opaque random token, the cookie value |
| `user_id` | — | Foreign key → `User.id`, `ON DELETE CASCADE` |
| `created_at` | — | |
| `expires_at` | `timestamptz` | 30 days, extended on use |

#### `Tombstone`

Kept only for banned or underage accounts that were erased, so erasing an account cannot be used to dodge a ban or the age check. No email, name or birthdate.

| Field | Type | Constraints / notes |
|---|---|---|
| `google_sub` | `text` | Primary key. A login with a matching value gets `403` |
| `reason` | `text` | `"banned"` or `"underage"` |
| `report_summary` | `text` | Nullable. Written by the erase script from the reports filed against a banned user, before those reports are removed with the account |
| `created_at` | `timestamptz` | |

#### `Moment`

| Field | Type | Constraints / notes |
|---|---|---|
| `id` | — | Primary identifier |
| `created_at` | — | |
| `user_id` | — | Foreign key → `User.id` (the host), `ON DELETE CASCADE` |
| `category_id` | — | Foreign key → `Category.id` |
| `title` | `text` | 3 to 80 characters |
| `description` | `text` | Up to 1000 characters |
| `start_time` | `timestamptz` | Must be between now and now + 24 h when created or edited |
| `duration_minutes` | `int` | 30 to 1440 inclusive, multiples of 15. Replaces `duration_hours` |
| `size` | `text` | Allowed values: `"cozy"` (max 5), `"group"` (max 12), `"party"` (max 1000, a technical ceiling) |
| `place_id` | `text` | `NOT NULL`. Google place ID sent by the client |
| `place_address` | `text` | Formatted address from Place Details. Shown only to attendees and the host |
| `location` | `geography(point, 4326)` | `NOT NULL`. Taken from the server's Place Details response, never from the client |
| `byov` | `boolean` | “Bring your own vice”; `DEFAULT false`. A label only: the host asks guests to bring alcohol or similar. The app does not verify legal drinking age beyond 18+. Hosts who want an older crowd set `min_age` (for example 21) and are responsible for their event. The UI and the Terms say so |
| `byof` | `boolean` | “Bring your own food”; `DEFAULT false` |
| `byod` | `boolean` | “Bring your own device”; `DEFAULT false` |
| `min_age` | `int` | Must be `>= 18`; `DEFAULT 18` |
| `max_age` | `int` | Must be `< 150`; nullable, `DEFAULT NULL` (no upper limit) |
| `pronouns` | `text[]` | `NOT NULL`, `DEFAULT {}`; allowed values: `"she/her"`, `"he/him"`, `"they/them"` |
| `cancelled_at` | `timestamptz` | Nullable. Set when the host deletes a moment other people joined, or when an admin cancels a moment. Reversible by an admin |

There is no stored end time. `end_time = start_time + duration_minutes` is computed in queries, and a moment is active while `end_time > now()` and `cancelled_at IS NULL`.

**Approximate pin.** The API never returns `location` to non-participants. It returns `approx_location`: the real point moved by a deterministic offset of up to 300 m, derived from a hash of `moment.id` plus a server secret (`PIN_SECRET`). It is computed at read time, nothing extra is stored, and it does not change between requests, so refreshing the map cannot average it out. Every distance value (`distance_km`) is computed from `approx_location`, never from `location`, otherwise repeated queries from different centers could triangulate the exact point. Because hosts must pick a known public place, this is a soft privacy layer, not a secret.

**Eligibility filters (age and pronouns).**
- An empty `pronouns` list means everyone is welcome. A user matches if their `pronouns` list shares at least one value with the moment's list.
- A user matches the age filter if `min_age <= age` and (`max_age` is `NULL` or `age <= max_age`).
- A user with no pronouns set matches only moments with an empty pronoun list.
- The host is never filtered out of their own moment.
- Eligibility is checked when a user joins, not afterwards. Someone who has already joined keeps access if they later change their pronouns or age out of a filter.
- An ineligible user does not see the moment at all: it is absent from the map and list, and the detail page and join return `404`. The server enforces this in the query and again on join.

#### `Moment_Attendees`

| Field | Type | Constraints / notes |
|---|---|---|
| `id` | — | Primary identifier |
| `created_at` | — | |
| `user_id` | — | Foreign key → `User.id`, `ON DELETE CASCADE` |
| `moment_id` | — | Foreign key → `Moment.id`, `ON DELETE CASCADE` |
| `removed_at` | `timestamptz` | Nullable. Set when the host removes the attendee |

**Unique constraint:** (`user_id`, `moment_id`)

The host gets an attendance row in the same transaction that creates the moment, and counts toward capacity. A *participant* is a non-removed attendance row (the host included). Leaving deletes the user's row, so someone who left can join again. A removed row stays, so the unique constraint blocks rejoining (`403 removed`); it does not count toward capacity or the attendee count and gives no access to the exact location. Only participants can open an ended or cancelled moment (Past tab) and see the exact location and attendee list. A banned user's attendance rows are ignored by every query.

#### `Category`

| Field | Type | Constraints / notes |
|---|---|---|
| `id` | — | Primary identifier |
| `created_at` | — | |
| `slug` | `text` | `NOT NULL`, `UNIQUE` |
| `name` | `text` | |
| `description` | `text` | |
| `icon` | `text` | A Lucide icon name. Replaces `icon_url`, so there are no image files to host |

Fixed seed list owned by the repo (migration or seed file), no category UI and no user-created categories. One category per moment. The 7 categories: `sports`, `food-drink`, `outdoors`, `games`, `arts-music`, `work-study`, `other` (fallback). No category filter on the map in v1.

#### `Report`

| Field | Type | Constraints / notes |
|---|---|---|
| `id` | — | Primary identifier |
| `created_at` | — | |
| `reporter_id` | — | Foreign key → `User.id`, `ON DELETE CASCADE` |
| `reported_user_id` | — | Foreign key → `User.id`, `ON DELETE CASCADE`. When an admin erases a banned user, the erase script first copies a summary of these reports into `Tombstone.report_summary` |
| `moment_id` | — | Nullable, foreign key → `Moment.id`, `ON DELETE SET NULL`. Always set when the report is created |
| `reason` | `text` | `"harassment"`, `"spam"`, `"unsafe"`, `"other"` |
| `details` | `text` | Up to 1000 characters |
| `moment_title` | `text` | Snapshot of the moment at report time |
| `moment_description` | `text` | Snapshot |
| `moment_start_time` | `timestamptz` | Snapshot. The place name and address are not snapshotted |
| `notified_at` | `timestamptz` | Nullable. Set when the admin email was sent. The report is stored first, so a failed email never loses it, and an admin script lists reports where this is `NULL` |

**Unique constraint:** (`reporter_id`, `reported_user_id`, `moment_id`). A report is made one of two ways: from an attendee list (reporter and reported user are both participants), or from a moment's page (the reported user is the host, and the reporter can see the moment and is not the host). No self-reports.

### 5.2 API Contract
All routes are JSON under `/api/v1`. The `v1` is the API version, not the app version (see 9.5): it changes only when a breaking change to the contract is needed, so an older client keeps working while a newer one moves to `/api/v2`. Times are ISO 8601 UTC strings. Request bodies are validated with the shared zod schemas.

**Errors** always look like `{ "error": { "code": "...", "message": "...", "details": ... } }` (`details` optional). Status codes: `400` validation, `401` no session, `403` blocked state or action, `404` not found or not visible, `409` conflict, `422` business rule, `429` rate limit (with `retry_after_seconds`).

Every authenticated route first checks the session, then `is_banned` (`403 banned`, session cleared), then onboarding (`403 onboarding_required`). Only `GET /api/v1/me`, `POST /api/v1/me/onboarding` and logout are reachable before onboarding is done. A general rate limit of about 120 requests per minute per session applies to the whole API.

**Auth baselines.**
- CORS allows only the exact `WEB_ORIGIN`, with credentials, never a wildcard.
- Mutating requests (`POST`, `PATCH`, `DELETE`) must carry an `Origin` header equal to `WEB_ORIGIN` and a JSON content type, in addition to the `SameSite=Lax` cookie.
- The OAuth `state` value is random, single-use and expires after 10 minutes. A bad, reused or expired state returns `400`.
- A new session id is issued at every login, any old session cookie is discarded.
- Sessions expire after 30 days idle and 90 days absolute. These two numbers and the 5 second timeout below are defaults to review.
- Calls to Google (OAuth, Places) and Resend have a 5 second timeout.

| Endpoint | Request | Success | Errors |
|---|---|---|---|
| `GET /api/v1/health` | none | `200 {status:"ok", version}`, where `version` is the app version from the root `package.json` (for example `"0.1.0"`, no `v`) | none |
| `GET /api/v1/auth/google` | none | `302` to Google | none |
| `GET /api/v1/auth/google/callback` | `code`, `state` | `302` to the app, session cookie set | `403 banned`, `403 underage`, `400` bad state |
| `POST /api/v1/auth/logout` | none | `204` | none |
| `GET /api/v1/me` | none | `200` profile plus `status` (`ok` or `onboarding_required`) | `401` |
| `POST /api/v1/me/onboarding` | `birthdate`, `username`, `pronouns[]`, `accept_terms: true` | `200` profile | `400` (including terms not ticked), `403 underage` (session deleted), `409 username_taken`, `409 already_onboarded` |
| `PATCH /api/v1/me` | `username`, `pronouns[]` | `200` profile | `400`, `409 username_taken` |
| `DELETE /api/v1/me` | `confirm: "delete"` | `204`, session cleared | `400` |
| `GET /api/v1/categories` | none | `200 [{id, slug, name, description, icon}]` | none |
| `GET /api/v1/moments` | `lat`, `lng`, `radius` (1 to 25 km) | `200 {moments[], truncated}`: `id`, `title`, `category`, `start_time`, `end_time`, `size`, `attendee_count`, `approx_location`, `distance_km` (computed from the approximate pin) | `400` (radius over 25 or bad coordinates) |
| `GET /api/v1/moments/:id` | none | `200`, in the response shape for the viewer (see "Response shapes") | `404` (missing, ineligible, banned host, or ended or cancelled and not a participant) |
| `POST /api/v1/moments` | `place_id`, `category_id`, `title`, `description`, `start_time`, `duration_minutes`, `size`, `byov`, `byof`, `byod`, `min_age`, `max_age`, `pronouns[]` | `201` detail | `400`, `422 place_not_allowed`, `422 start_outside_window`, `429` |
| `PATCH /api/v1/moments/:id` | any editable subset | `200` detail | `400`, `403` not host, `404`, `409 locked_after_join`, `409 size_below_attendees`, `409 flag_cannot_be_added`, `409 cancelled`, `422` |
| `DELETE /api/v1/moments/:id` | none | `204`. Cancels the moment if anyone else is a participant, otherwise deletes it | `403` not host, `404` |
| `POST /api/v1/moments/:id/join` | none | `200` detail (now with exact location) | `404`, `403 removed`, `409 already_joined`, `409 full`, `409 ended` |
| `DELETE /api/v1/moments/:id/join` | none | `204` | `404`, `409 host_cannot_leave`, `409 not_joined` |
| `DELETE /api/v1/moments/:id/attendees/:userId` | none | `204` | `403` not host, `404`, `409 cannot_remove_self` |
| `GET /api/v1/me/moments` | `tab`: `hosting`, `joined` or `past` | `200 {moments[]}` | `400` |
| `POST /api/v1/moments/:id/attendees/:userId/report` | `reason`, `details` | `201`, admin email sent best-effort | `400`, `403` reporter not in the moment, `404`, `409 already_reported`, `429` |
| `POST /api/v1/moments/:id/report` | `reason`, `details` | `201`, admin email sent best-effort | `400`, `404` (moment not visible to the reporter), `409 own_moment`, `409 already_reported`, `429` |

**Nearby query (`GET /api/v1/moments`).** Returns at most 100 moments, only not-ended and not-cancelled ones, only moments the user is eligible for (see 5.1), excluding moments hosted by banned users, ordered by `start_time` ascending. Distance is shown but is not the sort key. `truncated: true` is set when more than 100 match, and the UI suggests a smaller radius. There is no pagination in v1. The server never writes the user's `lat`/`lng` to the database, and application logs record only the route and status, never query strings.

**Response shapes.** Responses are built from explicit shapes, never by returning a database row.
- *Public shape* (any eligible user who is not a participant): `id`, `title`, `description`, `category`, `start_time`, `end_time`, `duration_minutes`, `size`, `is_full`, `byov`, `byof`, `byod`, `min_age`, `max_age`, `pronouns`, `attendee_count`, `approx_location`, and `viewer` (`is_host`, `is_participant`). It never includes `place_id`, `place_address`, `location`, `attendees` or the host's user id.
- *Participant shape* (the host and non-removed attendees): the public shape plus `location`, `place_address`, `place_id` and `attendees[]` (username, avatar, pronouns).
- *Cancelled shape* (participants only): `id`, `title`, `start_time`, `cancelled_at`, `viewer`. No location and no attendee list.
- The nearby list uses a subset of the public shape. Hidden fields must also be absent from error bodies, logs and Sentry events.

**Underage rejection (`POST /api/v1/me/onboarding`).** One transaction: write `birthdate` only (no username, no terms timestamp), delete the user's sessions, and return `403 underage`. The row stays, so the next login is `403 underage` again, no tombstone is needed for that. An underage user cannot reach `DELETE /api/v1/me`, so erasure is by email to the contact address, and the erase script then writes the tombstone. `409 already_onboarded` applies only when `birthdate` is set and the user is 18 or older.

**Creation limit.** `POST /api/v1/moments` validates and calls Place Details first, then in one transaction runs `UPDATE "user" SET last_moment_created_at = now() WHERE id = $1 AND (last_moment_created_at IS NULL OR last_moment_created_at < now() - interval '1 hour')`. If no row is updated the request gets `429` with `retry_after_seconds`. Two parallel creates cannot both pass. If the create fails later in the transaction, it rolls back and the hour is not used up.

**Place check (`POST` and `PATCH` that change the place).** The client sends only `place_id`. The server calls Place Details with a field mask of `id`, `location`, `types`, `formattedAddress` (Essentials tier) and parses the response with zod. It returns `422 place_not_allowed` unless `types` contains an allowlisted public type. Starting allowlist (all verified in Places API (New) Table A): `park`, `library`, `cafe`, `coffee_shop`, `restaurant`, `community_center`, `playground`, `tourist_attraction`. Gyms are left out as semi-private. Candidates to add later, also valid types: `city_park`, `plaza`, `picnic_ground`, `dog_park`, `botanical_garden`, `garden`, `skateboard_park`, `amphitheatre`. The list lives in one config file in `packages/shared`.

**Join and leave.** Join runs in one transaction: `SELECT ... FOR UPDATE` on the moment row, check eligibility (only here, see 5.1), check ended and cancelled, count non-removed attendees against the size cap (cozy 5, group 12, party 1000), insert. Two simultaneous joins for the last seat cannot both succeed (`409 full`). Joining is allowed until the moment ends. Leave deletes the user's attendance row. A user who left can join again, a removed user cannot (`403 removed`).

**Cancel or delete (`DELETE /api/v1/moments/:id`).** If anyone else is a participant, the moment is cancelled: `cancelled_at` is set. It disappears from the map, the list and the Hosting tab. Participants see a "This moment was cancelled" page (title and time only) under Past. A cancelled moment cannot be edited (`409 cancelled`). If the host is the only participant, the row is hard-deleted. The creation hour is already used, so cancelling or deleting does not free it.

**Edit rules (`PATCH`).**
- Always editable until the moment ends or is cancelled: `description`. Hosts use it for logistics, such as where exactly to meet.
- Editable only while the host is the only non-removed attendee, locked afterwards (`409 locked_after_join`): `title`, `category_id`, `place_id` (so `location` and `place_address`), `start_time`, `duration_minutes`, age filters, pronoun filters. If everyone else leaves, the lock lifts, because nobody is committed any more.
- `byov`, `byof`, `byod`: free to change while the host is the only attendee. After anyone else joins they can only be turned off, never on (`409 flag_cannot_be_added`).
- `size` can only go up, never below the current attendee count (`409 size_below_attendees`).
- To change a locked field the host cancels the moment and creates a new one. The 1/hour limit still applies.
- Edits run the same validation as create (place check, start window).

**Account deletion (`DELETE /api/v1/me`).** Hard delete: sessions, attendance rows, hosted moments (including upcoming ones other people joined), and reports the user filed. People who joined those moments see "not found", with no notification. That is an accepted limitation, because erasing an account erases what it created, and the confirmation dialog warns the user. If the account is banned or was rejected as underage, a `Tombstone` row (`google_sub`, reason, timestamp, and for banned users `report_summary`) is kept so a later login with the same Google account gets `403`. Banned and underage users cannot reach this route, so for them erasure is by email and the erase script. The web app shows a "type delete to confirm" dialog.

### 5.3 External Services / LLM Contract
What you send to third parties (prompts, schemas) and how you validate what comes back. No LLM is used by the app.
- Google OAuth: server-side authorization code flow. The API exchanges the code and reads the Google account ID (`sub`), email, name and picture. The name is used only to suggest a username and is not stored. Production consent screen: check Google's requirements (a privacy policy link is believed to be required) before leaving testing mode
- Places API (New), Autocomplete: browser, restricted to `(regions)` and postal codes for the city/ZIP search, and to places for the host form. The browser key is restricted to `app.mingling.social` (and `localhost` for development)
- Places API (New), Place Details: server only for the host form, with the field masks in 5.2 and 7.4. The server key is restricted to the Places API and responses are parsed with zod before use. The city/ZIP fallback is browser only: after a place is picked, the browser asks Google for just its `location` with the browser key (Essentials tier, counted in 7.4). No API endpoint is involved, so no extra authorization is needed
- Google Maps JS API: renders the map in the browser
- Resend: one email per report to `ADMIN_EMAIL`, including the report snapshot. The report is stored first and sending is best-effort (5 second timeout)
- Sentry: error reports with email, birthdate, location and query strings scrubbed
### 5.4 Frontend
Pages, key components, state management, and where data is fetched.

| Route | What it is |
|---|---|
| `/` | Map with approximate pins, nearby list below it, radius picker, city/ZIP fallback |
| `/moments/:id` | Detail, Join/Leave, attendee list, report buttons, "ended" and "cancelled" pages |
| `/moments/new` | Host form with the place picker |
| `/moments/:id/edit` | Edit form, locked fields disabled after someone joins |
| `/my-moments` | Tabs: Hosting, Joined, Past |
| `/settings` | Username, delete account |
| `/login`, `/onboarding`, `/suspended`, `/faq`, `/privacy`, `/terms` | Public and gate screens |

- Every route except `/login`, `/faq`, `/privacy`, `/terms` and `/suspended` needs a session. `GET /api/v1/me` drives redirects: `onboarding_required` goes to `/onboarding`, `banned` goes to `/suspended`, no session goes to `/login`
- React Router for routing
- TanStack Query for all server state: client side caching, loading states, invalidation. Query keys: `['me']`, `['moments', {lat, lng, radius}]`, `['moment', id]`, `['my-moments', tab]`, `['categories']`. Mutations invalidate the relevant keys
- Leave is optimistic. Join is not (it can fail with `409 full` or `404`), it shows a spinner until the server answers
- Search center is stored in `localStorage` behind a small React context. No global store (Redux, Zustand)
- React Hook Form with zod resolvers, using the schemas from `packages/shared`
- The list under the map is the accessible equivalent of the pins. If the Maps API fails or hits quota, the list is shown alone
- Times are stored in UTC and shown in the browser's timezone with the timezone abbreviation next to them
- The footer shows the app version (`v0.1.0` format), read from the root `package.json` at build time
### 5.5 Backend
Services, business logic, and where each step of a request happens.
- Express API in feature folders: `auth`, `me`, `moments`, `attendance`, `reports`, `categories`. Each has routes (parse and validate with shared zod, return the response), a service (business rules: eligibility, locks, capacity, place check) and queries (SQL via Kysely). Routes never touch SQL, services never touch `req` or `res`
- Middleware order on authenticated requests: load session, reject banned, reject not-onboarded, general rate limit
- Moment creation: the 1/hour limit is one atomic conditional update on `User.last_moment_created_at` inside the create transaction (see 5.2). Place Details is called before the transaction
- Admin scripts in `apps/api/scripts/` (`ban`, `unban`, `reset-birthdate`, `erase-user`, `cancel-moment`, `list-unsent-reports`) call the same services as the app, so they cannot drift from its rules. Banning also deletes the user's sessions. Bans are reversible: a banned user's moments and attendance are filtered out of every query, not deleted
- A banned user sees nothing in the app. Every request gets `403 banned`, and the login callback shows a static suspended page with the contact address
- Places access sits behind a small interface (`getPlaceDetails(placeId)`) so tests can fake it
### 5.6 UI Design
Colors, themes, layout notes, key screens, and links to mockups.
- Tailwind CSS + shadcn/ui, mobile-first, 360px and up
- Key screens are the routes in 5.4. Colors, theme and mockups are not designed yet
- WCAG 2.2 AA: keyboard operable, the list is the equivalent of the map
### 5.7 Error Handling / Failure Modes
Everything that can go wrong at runtime, and what the user sees for each.
- Location permission denied → ask for a city/ZIP instead (Places Autocomplete)
- No moments nearby → empty state with "Host the first one" button
- Moment ended → "This moment has ended" page (participants only). Cancelled by the host or an admin → "This moment was cancelled" page (participants only). Everyone else gets 404. If the host deleted their account, participants get the same 404 as a missing moment (accepted, no notifications in v1)
- Joining twice → 409, UI shows "Already joined"
- Moment is full → 409 `full`, "Fully booked" banner
- Removed by the host → 403 `removed`, "You can't join this moment"
- Place not allowed → 422, "Pick a public place such as a park or café"
- Moment or filter not visible to you → 404, same page as a missing moment
- Rate limit hit → 429, "You can host again in X minutes"
- Banned user → 403, signed out, static suspended page with contact address
- Under 18 → 403, signed out with a message and a link to the FAQ
- Locked field after someone joined → 409, "Cancel this moment and create a new one to change that"
- Maps API fails or hits quota → list view fallback, error to Sentry
- Server/db down → friendly error + retry button
### 5.8 Launch Area
- ZIP 80231 (Denver, CO). Centroid 39.67932, -104.88433 (GeoNames), radius 5 km
- `LAUNCH_CENTER` and `LAUNCH_RADIUS_KM` live in `packages/shared`, added with the nearby search (PR 7). The dev seed script and the success-metric query use them
- Measure only: the app accepts moments anywhere. People outside the area see the empty state
## 6. Alternatives Considered & Tradeoffs
Every real decision, the options, a plain-language note on the tradeoff, and the chosen one marked ✅. Short outcomes are in 10.2.

### 6.1 Frontend/backend split
- ✅ **Separate React app + Express API.** More moving parts to deploy, but a future native app can reuse the API as is
- **Next.js (bundled frontend and backend).** One deployment and less glue, but the backend logic would be tied to the web framework, so a native app later would be harder

### 6.2 Web app vs native app
- ✅ **PWA / mobile-first web app first.** Gets the app on phones with no app store work. Fewer device features than native
- **Native app.** Better device access, but app store review, two platforms and much more work for a solo developer

### 6.3 Hosting
- ✅ **Railway.** Cheap, quick to deploy, one-click rollback to a previous deployment, you already know it. Less control and fewer services than AWS
- **AWS + Docker.** More control, but the setup alone (database, load balancer, networking) costs more than the $10/month budget and adds a lot of ops work for one developer. The repo still keeps a `Dockerfile` so a later move is cheap

### 6.4 Sign-in flow and sessions
- ✅ **Server-side redirect flow + Postgres session (HttpOnly Lax cookie).** The frontend never touches tokens, and banning or logging out takes effect immediately because the session row is deleted. Needs a shared parent domain for the cookie
- **Google button in React, ID token posted to the API.** Easier to reuse in a native app, but puts more auth logic in the frontend
- **Stateless JWT.** No session table, but a banned user keeps access until the token expires

### 6.5 Approximate pin
- ✅ **Server computes a stable offset (up to 300 m) at read time from `moment.id` + a secret.** Nothing extra stored and the pin never moves between requests. The offset is a soft layer, since places are public anyway
- **Store a random offset column at create time.** Same result, but an extra column and it must be recomputed when the place is edited
- **Snap to a coarse grid.** The pin never moves, but pins visibly cluster and reveal the cell edges

### 6.6 18+ check
- ✅ **Birthdate at onboarding, write-once, with a confirmation step.** The only option that makes `min_age`/`max_age` filters enforceable. A wrong year is fixed through the FAQ and an email, with an admin script resetting `birthdate`. Under-18 is derived from `birthdate`, with no extra flag
- **A single "I'm 18+" checkbox.** Less personal data, but age filters on moments could not work

### 6.7 Reports
- ✅ **A `Report` table plus an email through Resend.** You can spot repeat reporters and offenders and keep history. Bans are a manual admin script
- **Email only.** Simpler, but no history and an email can get lost

### 6.8 Moment time model
- ✅ **Start within 24 h, `duration_minutes` (30 to 1440), end time computed, expiry enforced in the query.** The map is correct even if no job runs. Joining stays open until the end, which fits drop-in moments
- **Whole-hour durations (the original `duration_hours`).** Simpler, but a 90 minute coffee meetup is impossible
- **Delete moments after 30 days (the original design).** Less stored data, but you wanted to keep history, so it was removed

### 6.9 Visibility of ended moments
- ✅ **Only the host and attendees can open an ended moment (Past tab), kept indefinitely.** Protects exact locations and attendee lists after the event
- **Public by link.** Friendlier for sharing, but keeps exposing place and attendee details to anyone

### 6.10 Account deletion
- ✅ **Hard delete, plus a tiny tombstone (`google_sub`, reason, time) only for banned or underage accounts.** Honors "delete my data" while stopping ban and age-check dodging. Needs a `google_sub` column
- **Hard delete, no tombstone.** Simpler, but a banned user could delete and re-register
- **Soft delete (scrub and keep the row).** References keep working, but scrubbing logic is needed in every query

### 6.11 Place picker and public places
- ✅ **Client sends only `place_id`; the server checks types against an allowlist and takes the location itself.** A client cannot post fake coordinates. No place name is requested (Pro tier), so hosts are asked not to put the venue name in the title, which is an accepted soft leak
- **Trust client coordinates plus a place name.** Cheaper and simpler, but anyone could host at a private address

### 6.12 Filtered-out moments (age and pronouns)
- ✅ **Hidden.** One rule: not in the list, `404` on detail and join. Excluded people cannot tell a filter exists. A shared link just shows "not found"
- **Visible with Join disabled and a reason.** Clearer for users but tells excluded people about the filter and needs two code paths

### 6.13 Host as attendee and removing attendees
- ✅ **Host has an attendance row and counts toward capacity; host can remove attendees (`removed_at`, no rejoin).** One rule for who sees the exact location, and the host has a way to deal with a disruptive person before the event
- **No host removal in v1.** Less to build, but the host could only report people and wait for a ban

### 6.14 Banned users
- ✅ **No access at all; their moments and attendance are hidden, not deleted.** A mistaken ban can be undone, and a banned person cannot keep watching where people meet
- **Read-only access.** Lets them see their history, but needs a second authorization level and keeps showing them locations
- **Hard delete their moments.** Cleaner, but irreversible

### 6.15 Search center and results
- ✅ **Browser location, then a Places Autocomplete city/ZIP fallback. Radius 1/5/10/25 km (default 5), max 100 results ordered by soonest start, no pagination.** No new Google service, and the user's location is never written to the database
- **A postal-code lookup file for the fallback.** Avoids Google but covers one country and needs maintenance
- **Pagination.** More code than a neighborhood launch needs, a smaller radius narrows the list instead

### 6.16 Editing after others join
- ✅ **Only `description` stays editable. `title`, category, place, time, duration and filters lock after anyone else joins (the lock lifts if everyone else leaves). Requirement flags can only be turned off. Size can only go up.** With no notifications in v1, nobody can be told about a change, so anything that changes what the event is, or sends someone to the wrong place or time, is blocked. `description` stays open because that is where hosts add logistics
- **Lock everything after the first guest (edit before, cancel after).** Simplest, but a host could no longer add "meet by the red bench"
- **Allow any edit any time.** Least code, worst safety outcome
- **Reset the creation rate limit when a moment is deleted.** Easier recovery from a mistake, but a loophole for spam

### 6.17 Reports and deleted moments
- ✅ **A report keeps a snapshot of title, description and start time, and a moment other people joined is cancelled, not deleted (6.26).** Evidence survives either way, and hard deletion is still real for a moment nobody joined
- **Soft-delete every moment.** Keeps all evidence, but every query needs a filter and it conflicts with account deletion
- **Report the user only.** Least work, but no context about which event

### 6.18 Categories
- ✅ **A fixed list owned by the repo, with Lucide icon names.** Consistent icons and no moderation of category names. Changing the list is a code change
- **Free-text tags.** Flexible, but duplicates, typos and moderation work

### 6.19 Usernames and what others see
- ✅ **Unique, case-insensitive username; others see username, avatar and optional pronouns. The attendee list is visible only to attendees and the host. No public profile pages.** Strangers at a public place cannot be browsed by anyone with the app
- **Public attendee list.** Easier to decide whether to join, but exposes names and avatars to anyone

### 6.20 Join behavior in the UI
- ✅ **Leave is optimistic, Join waits for the server.** Join can legitimately fail (`full`, not eligible), and showing "Joined" and taking it back is confusing
- **Optimistic for both.** Feels faster, but confusing on failure

### 6.21 Repo layout and database access
- ✅ **pnpm monorepo with a shared package, `pg` + Kysely, SQL migrations.** One set of validation rules, typed queries, and PostGIS stays in plain SQL
- **Two repos.** Schemas copied by hand
- **Prisma.** Popular, but no native `geography` support, so the main feature would be raw SQL anyway

### 6.22 Testing without Google
- ✅ **A test-only login route (needs `NODE_ENV=test` and `ENABLE_TEST_LOGIN=true`, and the server refuses to boot if the flag is set in production), plus a fakeable Places interface.** Real Google sign-in cannot be automated, and the real callback is still covered by one test with a faked Google response
- **Automate real Google login.** Google blocks bots and can lock test accounts

### 6.23 Domain and hostnames
- ✅ **Own `mingling.social` (Porkbun) and deploy to `app.mingling.social` and `api.mingling.social` from PR 2.** Real sign-in and the shared cookie get tested at PR 4, ten PRs sooner than the earlier plan. Costs a $6.69 first year and $34.50 a year to renew
- **Railway default hostnames until PR 14, buy the domain later.** Free until then, but the cross-subdomain cookie and production OAuth redirect stay untested until the end (`up.railway.app` is on the public suffix list, so default hostnames cannot share a cookie)
- **A cheaper domain ending.** Lower renewal cost, but changing the domain later means changing the cookie domain, the OAuth redirect and the DNS together

### 6.24 Launch area
- ✅ **Measure only (a circle around 80231, radius 5 km).** You can test from anywhere, and the metric still counts only the launch area
- **Enforce it with `422 outside_launch_area`.** Keeps activity concentrated, but blocks testing elsewhere and needs a switch to open the next area

### 6.25 Terms acceptance record
- ✅ **A required checkbox enforced by the API, plus `User.terms_accepted_at`.** The gate is the onboarding itself, so the column only records when the user agreed, which cannot be rebuilt later
- **Checkbox only.** One fewer column, but no proof of when anyone agreed

### 6.26 Deleting a moment other people joined
- ✅ **Cancel it (`cancelled_at`) when others joined, hard-delete it when only the host is in it.** Attendees see a "cancelled" page instead of a bare `404`, and an admin can undo a mistaken cancel. Costs one more filter in queries. Account deletion still hard-deletes, so those attendees see "not found" (accepted, the dialog warns)
- **Hard delete always.** Simplest, but attendees get a confusing `404` with no notifications to explain it
- **Forbid deletion after someone joins.** Nobody is stranded, but a host with an emergency could not cancel

### 6.27 Eligibility after joining
- ✅ **Checked only at join.** Changing your pronouns or aging out of a filter later cannot evict you from a moment you already joined
- **Checked on every read.** Strictest, but a user could lose access to an event they planned to attend

### 6.28 Party size ceiling
- ✅ **Party is capped at 1000.** Room for a flash mob, and attendee list responses stay bounded
- **No limit.** Matches the original idea, but one moment could produce an unbounded list
- **A low cap such as 100.** Safer still, but would block a flash mob

### 6.29 Bring your own vice (`byov`)
- ✅ **Keep it as a label. Hosts are responsible, can set `min_age` (for example 21), and the Terms say so.** Keeps the playful feature the app was designed with
- **Cut it for v1.** Removes any alcohol or cannabis question, but drops a feature you wanted. Revisit with the legal review of the Terms

### 6.30 Version numbers
- ✅ **One minor per milestone (`v0.1.0` to `v0.8.0`), `v1.0.0` at the public launch, patches for fixes in between.** Versions line up with the plan, so `v0.4.0` means "the map works"
- **On-demand releases, bump derived from the changelog entries.** Flexible, but a version number says nothing about progress

### 6.31 Release tooling
- ✅ **Adapt the release scripts from the earlier project `better-yt-tv`.** Already proven, prints the git commands instead of running them, and fits the imperative commit style
- **release-please.** Automates release PRs and tags, but needs Conventional Commit messages
- **Manual tags only.** Nothing to build, but versions and the changelog drift apart

### 6.32 API path version
- ✅ **`/api/v1` from the first route.** A future native app cannot be force-updated, so a breaking change ships as `/api/v2` while old clients keep working. Costs one path prefix now
- **Unversioned `/api`.** Simpler, but adding a prefix later changes every route and every client at once

### 6.33 Changelog
- ✅ **A root `CHANGELOG.md` in Keep a Changelog format, linked from the README.** The common convention, readable on GitHub, no app code
- **Also an in-app changelog page.** Visible to users, but adds a route, a page and tests that v1 does not need

### 6.34 When a release happens
- ✅ **The release commit is the last commit of the milestone's final PR.** No extra PRs. The tag goes on the merge commit once the deploy is healthy
- **A separate release PR per milestone.** One-purpose diffs, but 8 more small PRs

## 7. Risks & Security
### 7.1 Risks and Mitigations
What could derail the project, and your plan for each.
- empty moments list, no active users - mitigated by launching in one area of one city at first, energy and focus can be used on a small advertising campaign, and personal usage
- spam moments - mitigated by forcing users to log in to real Google accounts with Google Oauth to use the app, as well as rate limiting moment creation
- age check is self-attested - accepted for v1, a minor can enter a false birthdate. The write-once birthdate stops trial and error, not a determined minor
- a bad public moment (spam, unsafe) could not be reported by someone who has not joined - mitigated by the public "report moment" path, the admin `cancel-moment` script and the hourly creation limit
### 7.2 Threat and Abuse Model
Untrusted inputs, how each could be abused, and the mitigation for each.
- Strangers will be meeting up
	- show an approximate area until someone joins (not an exact pin)
	- the client sends only a place ID, the server checks it against an allowlist of public place types, no private/residential addresses will be allowed for now
- Client coordinates, place names or filters sent by a client are never trusted. Location, eligibility and capacity are decided on the server
- Report abuse: two paths, from an attendee list (both are participants) or from a moment's page (the reporter can see the moment and is not the host). No self-reports, one report per (reporter, reported user, moment), and a rate limit of 5 reports per hour per user
- button to report user or moment: the report is stored in the `Report` table first, then emailed to an admin address best-effort. If Resend fails, the report is not lost (`notified_at` stays `NULL`)
- ability to mark User "banned" (admin script, reversible with `unban`), limiting their ability to use the app. A bad moment can be cancelled by an admin script
- 18 year old age minimum to use app (self-attested birthdate)
- rate limits on creating moments: limit moment creation to 1 per hour, counted even when the moment is deleted
- Ban and age-check evasion through account deletion is blocked by the tombstone
- Test-only login route can never be reached in production (two flags and a startup check)
- Place types are a soft check: an allowlisted Google type does not guarantee a place is public, open or safe. The Terms and FAQ carry host rules (meet in public, nothing illegal or dangerous, no harassment), prohibited content and safety guidance for guests
- Auth baselines: credentialed CORS to one origin, Origin check on mutations, single-use OAuth state, session rotation at login, idle and absolute session expiry (see 5.2)
- `byov` is a label only. The app does not verify legal age beyond 18+ (see 5.1)
### 7.3 Secrets and Privacy
Where secrets live, and what user data is stored, for how long, and why.
- Secrets live only in Railway variables (production) and a gitignored `.env` (local). A committed `.env.example` lists names only. See 9.2 for the list
- Stored per user: email (admin scripts), Google account ID (login key), username, avatar URL, birthdate (18+ check and age filters), pronouns (optional, filters), `terms_accepted_at`, sessions, attendance and moment history
- Moments, attendance and history are kept indefinitely so users have a "Past" tab. Ended moments are visible only to the host and attendees
- A user can delete their account (`DELETE /api/v1/me`). That removes the user, sessions, attendance, hosted moments and reports they filed. Banned or underage accounts keep a tombstone with only the Google account ID, reason and time
- The user's search center is not written to the database. It lives in the browser's `localStorage`, and the coordinates travel in `GET` query strings, so application logs record only the route and status and Sentry must not record query strings
- Sentry reports are scrubbed of email, birthdate, location and query strings
- Emails and birthdates are never shown to other users
### 7.4 Cost and Budget
Paid service prices, usage caps, and an estimate showing expected use fits the budget.
- Google Maps demo key for development, switch to Standard key before releasing v1.0
	-  Basic usage for the Maps Embed API, Mobile Native Maps SDKs (without a custom map ID), Street View Metadata, and Places IDs Only are completely free with no cap
	- **Pins are free, map loads are billed.** Adding custom markers or pins to a map does not add extra charges; you are only billed once each time the map initializes on a page.
	- Remain in the Essentials tier. **Field masks control your Places cap.** In the Places API , requesting basic fields like `location` and `formattedAddress` keeps you in the **10,000/month** Essentials tier. Including `displayName` bumps you to Pro (**5,000/month**), and requesting `rating` or `openingHours` bumps you to Enterprise (**1,000/month**). The app's Place Details mask is `id`, `location`, `types`, `formattedAddress` and the city/ZIP fallback uses `location` only
	- **hard daily quotas.** divide your monthly cap by 31 (e.g., 322/day for a 10,000 cap) to prevent accidental charges. Set these in the Google Cloud console before launch
- The 1 moment/hour creation limit and one Place Details call per create or place edit also limit Places usage
- Traffic model (assumptions to revisit after launch): about 200 signed-in users in the first month, about 20 visits each, so about 4,000 map loads. About 50 hosted moments, so about 50 host-form Autocomplete sessions and about 50 server Place Details calls. About 150 city/ZIP fallback searches (one Autocomplete session and one location-only fetch each). Everything is far below the 10,000/month Essentials cap quoted above. Check Google's current pricing page for the map-load free allowance before launch, this doc does not quote it
- A Google Cloud **billing budget with email alerts** (for example at 50% and 100% of a small monthly amount) in addition to the daily quotas, because quotas alone are not a spending strategy
- Railway (api, Postgres, static web): estimate within the $0–10/month budget, check actual usage after the first deploy
- Custom domain `mingling.social` (Porkbun, checked 12-24-2026): $6.69 the first year, $34.50 a year to renew, about $2.88 a month. Free with the domain: WHOIS privacy, Cloudflare-powered DNS and up to 20 email forwards
- Resend (about one email per report, so tens per month) and Sentry: free tiers, check limits before launch
## 8. Testing & Quality
### 8.1 Testing Strategy
What gets unit, integration and end to end tests, and with which tools.
- Unit (Vitest): validation schemas, time/expiry logic, age checks, eligibility matching, approximate pin offset
- Integration (Supertest + test Postgres with PostGIS): every API route, incl. 400/403/404/409/429
- E2E (Playwright, Chromium only in CI): sign in (test login route) → host → join happy path. Maps JS is stubbed, tests use the list view. Because the app is mobile-first, also run a manual smoke test on a real iPhone (Safari) and a real Android phone (Chrome) at Milestone 4 (map) and before launch. Playwright WebKit can be added to CI later
- Google is faked: the Places client is behind an interface with a fake returning a park, a restaurant and a private address. One integration test runs the real OAuth callback handler with a faked Google response
- Required tests, one per hard rule:
  - exact location and place address are absent from every response before joining
  - an ineligible user gets `404`, never `403`
  - two simultaneous joins for the last seat: one succeeds, one gets `409 full`
  - a banned user gets `403` and a cleared session
  - locked fields return `409 locked_after_join`, and requirement flags can only be turned off
  - a second creation within an hour gets `429`, even after the first moment was deleted
  - account deletion removes the user's data, and a banned user's tombstone blocks re-registering
  - `place_id`, `place_address` and `location` are absent from every non-participant response, including error bodies
  - `distance_km` comes from the approximate pin: repeated queries from different centers do not converge on the real point
  - eligibility is checked only at join: a joined user who changes pronouns keeps access
  - leaving deletes the attendance row and rejoining works, a removed user cannot rejoin
  - two parallel creates by one user: one `201`, one `429`
  - a host deleting a moment others joined sets `cancelled_at`: participants see the cancelled page, everyone else gets `404`
  - a user can report a moment they can see without joining it
  - `GET /api/v1/health` returns the version from the root `package.json`
  - the release script refuses on `main`, a dirty tree, a detached HEAD, a version that is not greater than the latest tag, and an empty `[Unreleased]`. It never runs `git add`, `commit`, `push` or `tag`, `--dry-run` writes nothing, and a release moves the `[Unreleased]` bullets under the new version heading
### 8.2 Engineering Standards
Lint/format, CI checks, accessibility target, supported screen sizes.
	- One GitHub Actions workflow on every PR to `main`: pnpm with a frozen lockfile, lint, typecheck, build, unit and integration tests against a `postgis/postgis` service container using the real migrations, then Playwright as a second job. All are required status checks, nothing merges red
	- WCAG 2.2 AA compliance
	- 360px wide phones and up
### 8.3 Monitoring / Logging
How you'll know it's broken in production (errors, uptime, alerts).
- Sentry error reporting (api and web), scrubbed of email, birthdate, location and query strings
- UptimeRobot for monitoring uptime with email alerts on `GET /api/v1/health`
## 9. Rollout
### 9.1 Milestones
Small, shippable slices in order, each with its own definition of done.
1. Skeleton: pnpm monorepo, CI, `docker-compose.yml` with PostGIS, migration runner, `GET /api/v1/health` returning the app version, a Vite + React + Tailwind + shadcn/ui page with an "API is healthy" badge and a version footer, deployed to Railway on `app.mingling.social` and `api.mingling.social`. `.env.example`. Check Kysely against the PostGIS radius query. Release tooling (`CHANGELOG.md`, `README.md`, `pnpm release`) ships as its own small PR. Ends with release `v0.1.0`
2. Auth: Google login, session, onboarding (birthdate, username, pronouns, terms checkbox, `terms_accepted_at`), `403 onboarding_required` gate, test-only login route. Ends with release `v0.2.0`
3. Host a moment: form + POST, place picker, server-side place check, categories, 1/hour limit, and a minimal moment detail page so the host lands somewhere. Ends with release `v0.3.0`
4. Nearby map: GET with radius, approximate pins, list, eligibility filtering, city/ZIP fallback. Manual smoke test on a real iPhone and Android phone. The dev only seed script (about 20 fake moments inside the launch area, never run against production) and `LAUNCH_CENTER` / `LAUNCH_RADIUS_KM` in `packages/shared` arrive here. Ends with release `v0.4.0`
5. Join/leave: attendance table, exact location after join, capacity lock, host removal. Ends with release `v0.5.0`
6. My Moments (Hosting, Joined, Past) + edit/cancel/delete with lock rules + settings (username) + account deletion. Ends with release `v0.6.0`
7. Safety: report user and report moment, `ban`, `unban`, `reset-birthdate`, `erase-user`, `cancel-moment` and `list-unsent-reports` admin scripts, general rate limits, backups check, Sentry with the `app_version` tag. Ends with release `v0.7.0`
8. Polish + launch in one neighborhood: FAQ, Privacy and Terms pages (with host rules and safety guidance), production OAuth client verified for launch, Google daily quotas and a billing alert, one backup restore test, manual iPhone and Android smoke test. Ends with release `v0.8.0`, then `v1.0.0` on the launch day
### 9.2 Deployment Plan
Where it runs, how it gets there, and how to roll back.
- Railway project with three services: `api` (built from the repo `Dockerfile`), PostGIS Postgres, and static `web`
- Local development on `localhost` (web 5173, API 3000) with a `docker-compose.yml` PostGIS service. `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` are for the database container only (local compose and the CI service container). The app needs only `DATABASE_URL`. On Railway `DATABASE_URL` references the Postgres service. Locally `COOKIE_DOMAIN` is unset, ports on `localhost` share a site, so the cookie works
- API variables: `DATABASE_URL`, `SESSION_SECRET`, `PIN_SECRET`, `COOKIE_DOMAIN`, `WEB_ORIGIN`, `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_PLACES_SERVER_KEY` (restricted to the Places API), `RESEND_API_KEY`, `ADMIN_EMAIL`, `SENTRY_DSN_API`, `ENABLE_TEST_LOGIN` (never set in production). Railway supplies `PORT`
- Web build variables (public, baked in by Vite): `VITE_API_BASE_URL`, `VITE_GOOGLE_MAPS_BROWSER_KEY` (restricted to the app domain), `VITE_SENTRY_DSN`. No secrets in `VITE_` variables
- Domain and hostnames: `mingling.social` is registered at Porkbun, with DNS managed there (Cloudflare-powered). The web app runs on `app.mingling.social` and the API on `api.mingling.social`, both added as custom domains on the Railway services through DNS records Railway shows (CNAME at the subdomains). Production values: `WEB_ORIGIN=https://app.mingling.social`, `COOKIE_DOMAIN=mingling.social`, `VITE_API_BASE_URL=https://api.mingling.social`, Google OAuth redirect `https://api.mingling.social/api/v1/auth/google/callback`. Resend needs its SPF and DKIM records added at the same DNS. Keep auto-renew on and the registrar lock enabled, the cookie and OAuth depend on this domain. Default `*.up.railway.app` hostnames cannot share a cookie across subdomains (verified: the suffix is on the public suffix list)
- Migrations run as Railway's pre-deploy command, before the new version takes traffic. They are forward-only and additive (expand, then contract). Destructive migrations ship as their own release
- Rollback: redeploy the previous Railway deployment. Safe because of the additive migration rule
- Backups: Railway volume backups exist (manual, or daily/weekly/monthly schedules). Schedules are on by default only for Postgres templates in Pro or Enterprise workspaces, so check your plan before launch. If it is not enough, add a nightly `pg_dump` job (Milestone 7). Restore a backup once into a new service before launch to prove it works
### 9.3 Done When
A concrete, checkable definition of v1 being finished.
- user can login with oauth and finish onboarding, create/edit/cancel/delete a moment, or join one that has already been created. Moment is viewable on the map and in the nearby list on `/` once created.
- a user can leave a moment, see My Moments (Hosting, Joined, Past), report another attendee or a moment, and delete their account
- an admin can ban and unban a user, reset a birthdate, erase an account and cancel a moment by script
- the launch area has a deployed app on the custom domain, with Privacy, Terms and FAQ pages
- every required test in 8.1 passes in CI
- `v1.0.0` is tagged on the launch day, and that date is written down for the success metric (2.3)
### 9.4 Future Work
Ideas for after v1, parked here so they don't creep in.
- friend list - suggest users to invite from friend list when moment is created
- in app chat amongst users that have added each other as friends
- notification system: email or push, including telling attendees when a moment changes or is deleted (this would also let the edit-lock rules be relaxed)
- native mobile app
- category filter on the map
- admin UI and an appeal flow
- more launch areas
- terms versioning and re-acceptance
- venue timezone (v1 shows times in the viewer's browser timezone with the abbreviation)
### 9.5 Versioning and Releases
- **Scheme:** SemVer, pre-1.0 until launch. The root `package.json` `version` is the only source of truth (no `v`). The workspaces (`apps/web`, `apps/api`, `packages/shared`) are private and have no `version`
- **Numbers:** milestone N complete is `v0.N.0` for N = 1 to 8, patches (`v0.N.1`) for fixes between milestones, `v1.0.0` is the public launch and a release-only change
- **Tags:** annotated `vX.Y.Z` on the merge commit of the PR that ends the milestone, pushed after the deploy is healthy (`GET /api/v1/health` shows the new version). Tags only, no GitHub Releases, no retroactive tags
- **Changelog:** root `CHANGELOG.md` in [Keep a Changelog](https://keepachangelog.com) format, linked from the README. `## [Unreleased]` on top, then `## [0.2.0] - YYYY-MM-DD` sections newest first, with bullets grouped under `Added`, `Changed`, `Fixed`, `Removed` and `Security`. Each PR with a user-visible change adds bullets under `[Unreleased]`. A release moves them under the new version heading. Tooling and docs-only changes get no entry
- **Release tooling:** `scripts/release.mjs` and `scripts/release/`, adapted from `better-yt-tv`. `pnpm release minor|patch|<x.y.z>` edits `package.json` and `CHANGELOG.md`, `pnpm release --dry-run` runs the same checks and writes nothing, `pnpm release:tag` prints the tag command. The script prints the git commands and never runs `git add`, `commit`, `push` or `tag` itself. It refuses on `main`, a dirty tree, a detached HEAD, a version not greater than the latest tag, and an empty `[Unreleased]`. The release commit subject is `Release vX.Y.Z` and it is the last commit of the milestone's final PR
- **Where the version shows:** `GET /api/v1/health` (`version`), the web footer (`vX.Y.Z`), and a Sentry tag `app_version` (added when Sentry is set up in Milestone 7). Sentry releases stay named by commit SHA
- **Separate version spaces:** the API path version (`/api/v1`) changes only on a breaking contract change, and the numbered database migrations are independent of the app version
- **Not in v1:** GitHub Releases, automated tagging, Conventional Commits tooling, an in-app changelog page
## 10. Open Questions & Decisions
### 10.1 Open Questions
- Contact address: a free Porkbun email forward such as `help@mingling.social` pointing to your own inbox is suggested, and not created yet. It is the value for `ADMIN_EMAIL` (env file) and is shown on the suspended page and in the FAQ. A forward only receives mail, replies go out from your own address
- Visual design: colors, theme and mockups are not decided
- Resolved: `id` columns are `uuid` (not guessable or countable, which fits hiding moments from ineligible users)
- Resolved: the tombstone keeps a `report_summary` text for reports against a banned user (see 5.1)
- Whether Railway backup schedules are available on your plan, and whether a `pg_dump` job is needed
- Google production OAuth requirements (a privacy policy link is believed to be required): check when creating the production client
- Whether to get a legal review of the Privacy Policy and Terms before a public launch (drafts are written from this doc, the assistant is not a lawyer)
- Launch plan: who hosts the first moments and where the launch is promoted is not designed yet
- Session lifetime (30 days idle, 90 days absolute) and the 5 second external timeouts are defaults to review
- Resolved: approximate pin (300 m stable offset, see 5.1), host removing attendees (yes), what a banned user sees (nothing), hosting (Railway)
### 10.2 Decisions Log
- Separate Express API over Next.js: reusable for a future native app
- PostGIS for geo queries: no extra search service needed
- Public places only: safety for v1
- Google OAuth only: fewer fake accounts, no password storage
- 18+ only: simpler safety and legal story. Self-attested birthdate, write-once, wrong year fixed by email and an admin script
- Capacity comes from size: cozy max 5, group max 12, party max 1000 (a technical ceiling); the host counts as a seat; "Fully booked" banner at max. Ranges shown to users are descriptive and may overlap on purpose
- Railway for hosting, with a `Dockerfile` kept for portability; all development on `localhost`, deployed from PR 2 on `app.mingling.social` and `api.mingling.social` (domain `mingling.social` at Porkbun, $34.50 a year to renew)
- Server-side OAuth redirect flow and Postgres sessions (HttpOnly Lax cookie on the parent domain)
- Approximate pin: server-side stable offset up to 300 m, computed at read time
- Reports stored in a `Report` table with a snapshot and emailed to `ADMIN_EMAIL`; bans and resets are admin scripts
- Moments: start within 24 h, `duration_minutes` 30 to 1440, end time computed, 30-day deletion removed, history kept
- Ended moments visible only to host and attendees (Past tab)
- Account deletion in v1 (hard delete, tombstone for banned and underage accounts)
- Client sends only `place_id`; server-side allowlist of public place types; no venue name or address before joining
- Age and pronoun filters hide moments from ineligible users (`404`)
- Host is an attendee; host can remove attendees; join is a locked transaction
- Banned users have no access; their moments are hidden, not deleted
- Search: browser location, then Places Autocomplete city/ZIP fallback; radius 1/5/10/25 km; max 100, soonest first
- Edit locks after someone joins; requirement flags can only be turned off; notification system is out of scope
- Fixed repo-owned category list (7), Lucide icon names
- Usernames unique case-insensitive; attendee list visible only to attendees and host; no public profiles
- Frontend: React Router, TanStack Query, optimistic Leave but not Join, no global store
- Monorepo with shared zod package; `pg` + Kysely; feature-folder backend
- CI with PostGIS service container; test-only login route guarded by two flags; Places behind a fakeable interface
- Milestone 1 includes a deployed frontend page. The dev seed script arrives with the nearby search in milestone 4
- Success metric: 10 moments and 25 joins in the launch area in 30 days, at least 5 moments hosted by others
- Launch area: ZIP 80231, 5 km radius, measured not enforced
- Privacy Policy, Terms and a required onboarding checkbox with `terms_accepted_at`
- Distances are computed from the approximate pin. Responses use explicit public, participant and cancelled shapes, so `place_id`, `place_address` and `location` never reach non-participants
- The city/ZIP fallback fetches only `location` from the browser with the browser key
- Leaving deletes the attendance row, removed users cannot rejoin, and eligibility is checked only at join
- A moment other people joined is cancelled (`cancelled_at`), not deleted. Only `description` stays editable after the first guest, and `title` and category lock with the other fields
- Party size has a ceiling of 1000
- Public "report moment" path, admin `unban` and `cancel-moment` scripts, and reports are stored before the email is sent
- The creation limit is an atomic conditional update, so parallel creates cannot bypass it
- `byov` stays as a label, hosts are responsible, and the Terms say so
- Auth baselines: credentialed CORS to one origin, Origin check on mutations, single-use OAuth state, session rotation at login, 30 day idle and 90 day absolute expiry, 5 second external timeouts
- Manual iPhone and Android smoke tests, a billing alert and one backup restore test before launch
- Versioning: SemVer, one minor per milestone (`v0.1.0` to `v0.8.0`), `v1.0.0` at the public launch, root `package.json` as the only source of truth, annotated tags on the merge commit
- Root `CHANGELOG.md` in Keep a Changelog format, linked from the README, no in-app changelog page
- Release scripts adapted from `better-yt-tv`: they print the git commands and never run them. The release commit is the last commit of the milestone's final PR
- API paths are versioned from the start (`/api/v1`)
- The running version is visible in the health response, the footer and a Sentry `app_version` tag
