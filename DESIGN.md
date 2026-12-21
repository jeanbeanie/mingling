# MingLing : Design Doc
JeanBeanie · 12-21-2026 · Status: Draft

## 1. Overview
### 1.1 Summary
An app that let's user create and find social moments located near them.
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
### 2.2 Non-Goals
What you are deliberately NOT doing yet, so nobody (including your AI agents) builds it.
- in app chat
- payments, event tickets
- friend lists
- recurring events
- native mobile app
### 2.3 Success Metrics
How you'll know it worked, with real numbers where possible.
- Moment is created in at least one city and joined by at least one person.
## 3. Users & Requirements
### 3.1 Target Users
Users who are looking for an open social event, located near them, to join within 24 hours.
Users who want to create an open social event and have people join within 24 hours.
### 3.2 User Stories
As a person looking for something to do and people to meet, I want to join a low stakes social event in my area.
As a person that plays a certain sport , I want to openly invite people in my neighborhood to join my game.
As a person that plans impromptu picnics in the local park, I want to elevate my next one to a neighborhood potluck.
As a remote tech worker, I want to quickly find a techie neighbor to body double with for the rest of my work day.
### 3.3 Functional Requirements
The user-visible things the system must do.
- Sign in / sign out with Google OAuth; must confirm 18+ on first login
- Map view of active moments nearby (approximate pins)
- Moment detail page: title, category, time, size, requirements, attendee count
- Host a moment: pick a public place, category, start time, duration, size, requirements
- Edit or delete your own moment
- Join / leave a moment; exact location shown only after joining
- "My Moments" page: hosting and joined
- Report a user
- Expired moments disappear from the map automatically
### 3.4 Non-Functional Requirements
Performance, limits, privacy, accessibility and availability, with real numbers.
- Moment sizes: cozy is 5 or less, group is between 5 and 12, party is 12 or more, without upper limit. Sizes are flexible enough that users can choose one and the app will limit attendees based on upper limits. ie: display moment is fully booked banner when max capacity has been hit
- Map with nearby moments loads in under 2s on 4G
- Search radius capped at 25 km; max 100 moments per request
- Exact location never sent to the client until the user has joined
- Moment creation rate limited to 1/hour per user
- Moments deleted 30 days after they end
- WCAG 2.2 AA; works on 360px wide phones and up
### 3.5 Constraints
Fixed limits: budget, deadlines, existing code or templates, required tools.
- Solo developer, built with AI agents + my review
- Stay inside Google Maps/Places free monthly caps
- Hosting budget: $0–10/month for v1
## 4. Proposed Solution
### 4.1 High Level Approach
A mobile-first web app with a separate REST API. The frontend shows a map of nearby moments; the API stores moments in Postgres with PostGIS and answers "what's near me" with a geo query. Exact locations stay on the server until a user joins.
### 4.2 Tech Stack
Languages, frameworks, libraries and hosting, with a few words on why.
- Frontend: React + Vite + TypeScript, TanStack Query, Tailwind + shadcn/ui
- Backend: Node + Express + TypeScript, zod for validation
- Database: Postgres + PostGIS (built-in radius queries)
- Auth: Google OAuth
- Maps: Google Maps JS API + Places API
### 4.3 Architecture Diagram
Main components and how they connect. Add a picture only if it helps.
React/Vite with map data -> fetch data Express -> Express grabs from Postgres db -> sends data to frontend
### 4.4 Components / Modules
Each major piece and its one responsibility.
- Map view: shows nearby moment pins
- Moment form: create/edit, place picker
- Moment page: details, join/leave
- Auth module: OAuth login, session, 18+ check
- Moments API: CRUD + nearby search
- Attendance API: join/leave, attendee counts
- Moderation: reports, ban flag
### 4.5 User Flow
The user's journey step by step, from first screen to finished result.
- open app -> see map with moments nearby pinned near approx locations, nearby moments displayed in a list below the map-> tap moment pin or item from list -> view details and hit join button -> see exact location
- open app -> click Host New Moment -> fill in details about location, requirements, and event size -> click Publish Moment (working title) -> see Moment page with details and number of attendees

## 5. Detailed Design
### 5.1 Data Model / Schemas

Fields without a specified type, nullability, or constraint are left open for implementation.

#### `User`

| Field | Type | Constraints / notes |
|---|---|---|
| `id` | — | Primary identifier |
| `created_at` | — | |
| `email` | — | `NOT NULL` |
| `username` | `text` | `NOT NULL` |
| `avatar_url` | — | Nullable; validate character length and require an HTTPS URL (format from OAuth provider) |
| `is_banned` | `boolean` | `DEFAULT false` |
| `birth` | `date` | |
| `pronouns` | `text[]` | `NOT NULL`, `DEFAULT {}`; allowed values: `"she/her"`, `"he/him"`, `"they/them"` |

#### `Moment`

| Field | Type | Constraints / notes |
|---|---|---|
| `id` | — | Primary identifier |
| `created_at` | — | |
| `user_id` | — | Foreign key → `User.id` |
| `category_id` | — | Foreign key → `Category.id` |
| `title` | `text` | |
| `description` | `text` | |
| `start_time` | `timestamptz` | |
| `duration_hours` | `int` | Between `1` and `24`, inclusive |
| `size` | `text` | Allowed values: `"cozy"`, `"group"`, `"party"` |
| `location` | `geography(point, 4326)` | `NOT NULL` |
| `byov` | `boolean` | “Bring your own vice”; `DEFAULT false` |
| `byof` | `boolean` | “Bring your own food”; `DEFAULT false` |
| `byod` | `boolean` | “Bring your own device”; `DEFAULT false` |
| `min_age` | `int` | Must be `>= 18`; `DEFAULT 18` |
| `max_age` | `int` | Must be `< 150`; nullable, `DEFAULT NULL` |
| `pronouns` | `text[]` | `NOT NULL`, `DEFAULT {}`; allowed values: `"she/her"`, `"he/him"`, `"they/them"` |

#### `Moment_Attendees`

| Field | Type | Constraints / notes |
|---|---|---|
| `id` | — | Primary identifier |
| `created_at` | — | |
| `user_id` | — | Foreign key → `User.id` |
| `moment_id` | — | Foreign key → `Moment.id` |

**Unique constraint:** (`user_id`, `moment_id`)

#### `Category`

| Field | Type | Constraints / notes |
|---|---|---|
| `id` | — | Primary identifier |
| `created_at` | — | |
| `slug` | — | |
| `description` | — | |
| `icon_url` | — | |
| `name` | — | |
### 5.2 API Contract
Each endpoint: method + path, request shape, success response, error codes with HTTP statuses.
- `GET /api/moments?lat=&lng=&radius=`
- `POST /api/moments`, `PATCH /api/moments/:id`, `DELETE /api/moments/:id`
- `POST /api/moments/:id/join`, `DELETE /api/moments/:id/join`
- auth (signup, login, logout)
### 5.3 External Services / LLM Contract
What you send to third parties (prompts, schemas) and how you validate what comes back.
- Google Maps plus auth
### 5.4 Frontend
Pages, key components, state management, and where data is fetched.
- React + Vite
- TanStack Query - client side caching, optimistic UI updates, loading states

### 5.5 Backend
Services, business logic, and where each step of a request happens.
- Express
### 5.6 UI Design
Colors, themes, layout notes, key screens, and links to mockups.
- Tailwind CSS + shadcn/ui
### 5.7 Error Handling / Failure Modes
Everything that can go wrong at runtime, and what the user sees for each.
- Location permission denied → ask for a city/ZIP instead
- No moments nearby → empty state with "Host the first one" button
- Moment expired or deleted after joining → "This moment has ended" page
- Joining twice → 409, UI shows "Already joined"
- Rate limit hit → 429, "You can host again in X minutes"
- Banned user → 403, signed out with a message
- Maps API fails or hits quota → list view fallback, error to Sentry
- Server/db down → friendly error + retry button
## 6. Alternatives Considered
### 6.1 Option A
Frontend/Backend bundled framework like Next.js was considered, but there may be a native mobile app made in the future and a separate API is easier to reuse.
### 6.2 Option B
PWA (installable web app) versus native app later
### 6.3 Why This Approach
A separate API keeps a future native app possible, PostGIS handles "near me" without extra services, and a PWA gets the app on phones without app store work.
## 7. Risks & Security
### 7.1 Risks and Mitigations
What could derail the project, and your plan for each.
- empty moments list, no active users - mitigated by launching in one area of one city at first, energy and focus can be used on a small advertising campaign, and personal usage
- spam moments - mitigated by forcing users to log in to real Google accounts with Google Oauth to use the app, as well as rate limiting moment creation
### 7.2 Threat and Abuse Model
Untrusted inputs, how each could be abused, and the mitigation for each.
- Strangers will be meeting up
	- show an approximate area until someone joins (not an exact pin)
	- match user inputted map location to known public locations, user must select one when creating moment, no private/residential addresses will be allowed for now
- button to report user, report goes to an admin email address
- ability to mark User "banned", limiting their ability to use the app
- 18 year old age minimum to use app
- rate limits on creating moments: limit moment creation to 1 per hour
### 7.3 Secrets and Privacy
Where secrets live, and what user data is stored, for how long, and why.
- .env file is gitignored, holds Google Oauth and Maps api keys
### 7.4 Cost and Budget
Paid service prices, usage caps, and an estimate showing expected use fits the budget.
- Google Maps demo key for development, switch to Standard key before releasing v1.0
	-  Basic usage for the Maps Embed API, Mobile Native Maps SDKs (without a custom map ID), Street View Metadata, and Places IDs Only are completely free with no cap
	- **Pins are free, map loads are billed.** Adding custom markers or pins to a map does not add extra charges; you are only billed once each time the map initializes on a page.
	- Remain in the Essentials tier. **Field masks control your Places cap.** In the Places API , requesting basic fields like `location` and `formattedAddress` keeps you in the **10,000/month** Essentials tier. Including `displayName` bumps you to Pro (**5,000/month**), and requesting `rating` or `openingHours` bumps you to Enterprise (**1,000/month**)
	- **hard daily quotas.** divide your monthly cap by 31 (e.g., 322/day for a 10,000 cap) to prevent accidental charges
## 8. Testing & Quality
### 8.1 Testing Strategy
What gets unit, integration and end to end tests, and with which tools.
- Unit (Vitest): validation schemas, time/expiry logic, age checks
- Integration (Supertest + test Postgres): every API route, incl. 400/403/404/409/429
- E2E (Playwright): sign in → host → join happy path
- Security tests: exact location never returned before joining
### 8.2 Engineering Standards
Lint/format, CI checks, accessibility target, supported screen sizes.
	- CI runs check command on every PR: build, lint, run tests must all pass before merging into main
	- WCAG 2.2 AA compliance
### 8.3 Monitoring / Logging
How you'll know it's broken in production (errors, uptime, alerts).
- Sentry error reporting
- UptimeRobot for monitoring uptime with email alerts
## 9. Rollout
### 9.1 Milestones
Small, shippable slices in order, each with its own definition of done.
1. Skeleton: repo, CI, Postgres + PostGIS, health route deployed
2. Auth: Google login, session, 18+ check
3. Host a moment: form + POST, place picker
4. Nearby map: GET with radius, approximate pins
5. Join/leave: attendance table, exact location after join
6. My Moments + edit/delete
7. Safety: report, ban, rate limit, expiry cleanup
8. Polish + launch in one neighborhood
### 9.2 Deployment Plan
Where it runs, how it gets there, and how to roll back.
- Look into deploying on AWS with docker
### 9.3 Done When
A concrete, checkable definition of v1 being finished.
- user can login with oauth, create/edit/delete a moment, or join one that has already been created. Moment is viewable in /moments list once created.
### 9.4 Future Work
Ideas for after v1, parked here so they don't creep in.
- friend list - suggest users to invite from friend list when moment is created
- in app chat amongst users that have added each other as friends
## 10. Open Questions & Decisions
### 10.1 Open Questions
- How "approximate" is the pin? (e.g. random offset within 300m?)
- Can a host remove an attendee?
- What exactly can a banned user still see?
- Where to host: AWS + Docker vs Railway (cheaper, already know it)?
### 10.2 Decisions Log
- Separate Express API over Next.js: reusable for a future native app
- PostGIS for geo queries: no extra search service needed
- Public places only: safety for v1
- Google OAuth only: fewer fake accounts, no password storage
- 18+ only: simpler safety and legal story
- capacity comes from size: cozy max 5, group max 12, party unlimited; "Fully booked" banner at max
- Size is a vibe label the host picks. Only the max is enforced: cozy max 5, group max 12, party no limit.
- Ranges shown to users (cozy ≤5, group ~5–12, party 12+) are descriptive and may overlap on purpose.

### Review TODO - Fix

- [ ] 2.3 Sharper metric, e.g. "10 moments hosted and 25 joins in the launch neighborhood in the first month"
#### Add to 5.1 (pronouns filter behavior)
- [ ] Empty list `{}` = everyone welcome
- [ ] Mismatch: moment hidden from that user, OR visible with Join disabled (pick one)
- [ ] User with no pronouns set: can / can't join filtered moments (pick one)
#### Add to 10.2 Decisions Log
- [ ] 5.2 For each endpoint: request shape, success response, error codes with HTTP statuses
- [ ] 9.2 Pick hosting (AWS + Docker vs Railway) and write the rollback plan
- [ ] 5.4 / 5.5 Fill in pages, components, state and backend services (agent can draft from this doc)
