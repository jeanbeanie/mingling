# MingLing

MingLing lets people create and find casual, free, "pop up" social moments close to where they are:
a coffee at the park, a pickup game, a body doubling work session. It is built for quick, nearby
meetups rather than organized events.

**Status:** early development. The API and a first web page run on Railway at `app.mingling.social`
and `api.mingling.social`. The first public launch is planned for one neighborhood in Denver.

## Highlights

**Tech stack**

| Area     | Choices                                                                                               |
| -------- | ----------------------------------------------------------------------------------------------------- |
| Language | TypeScript 6 in strict mode, across the API, the web app and the shared package                       |
| Monorepo | pnpm workspaces: `apps/api`, `apps/web` and `packages/shared` (Zod schemas used by client and server) |
| API      | Express 5, Kysely for typed SQL, PostgreSQL 17 with PostGIS, Zod schemas for config and responses     |
| Web      | React 19, Vite 8, Tailwind CSS 4, shadcn/ui                                                           |
| Testing  | Vitest 5 and Testing Library. API tests run against real throwaway Postgres databases, not mocks      |
| Infra    | Docker multistage images, Railway, Caddy, GitHub Actions                                              |

**What is built**

- **Three container images from one repo** (API, web and backup). CI builds all three on every pull
  request and smoke tests the web image: deep links fall back to the app, and a missing asset
  returns a real 404.
- **Encrypted nightly database backups.** `pg_dump`, then `age` encryption before the file leaves
  the server, then an upload to S3 with an IAM key that can only add files under one prefix. The job
  pings a healthchecks.io dead man's switch, so a missed night raises an alert. CI proves a backup
  restores, including PostGIS data, and that a bad database password, age key or destination stops
  the job without writing a file.
- **Migrations as a deploy step.** A small SQL migration runner (numbered files, one transaction per
  file, an advisory lock) runs as Railway's pre deploy command, before new code takes traffic.
- **Custom release tooling.** Version, changelog and tag commands that refuse unsafe states (on
  `main`, a dirty tree, a version that does not increase, an empty changelog) and never run a
  writing git command. Every rule has a test, and each test was checked by breaking the rule it
  guards.
- **One source of truth for the version.** The root `package.json` feeds the health endpoint and the
  web footer.
- **Geospatial queries proven early.** A PostGIS radius query (`ST_DWithin` on a `geography`
  column) runs through Kysely before any feature depends on it.

**Designed, in progress** (see the [design doc](docs/DESIGN.md))

- Privacy first location: the exact place stays hidden until someone joins, and map pins are offset
  with a keyed hash.
- Google sign in, server side sessions and an 18+ check.
- Race safe joining with row locks, so two people cannot take the last seat.

## Documentation

- [Design doc](docs/DESIGN.md): what is being built and why, with the tradeoffs behind each decision
- [Build plan](docs/PLAN.md): the pull request sequence and what each one delivers
- [Backups](docs/BACKUPS.md): nightly database backups and how to test a restore
- [Releasing](docs/RELEASING.md): how versions, the changelog and tags work
- [Changelog](CHANGELOG.md): what changed in each release

## Repository layout

| Path              | What it holds                                                         |
| ----------------- | --------------------------------------------------------------------- |
| `apps/api`        | Express API (`/api/v1`), SQL migrations, Kysely database access       |
| `apps/web`        | React page (Vite, Tailwind, shadcn/ui), served by Caddy in production |
| `packages/shared` | Zod schemas and constants used by both the API and the web app        |
| `scripts`         | Release tooling                                                       |
| `docs`            | Design doc, build plan, release procedure                             |
| `ops/backup`      | Nightly database backup image scripts                                 |

## Local development

Requires Node 22 (see `.nvmrc`), pnpm (`corepack enable` picks the pinned version) and Docker.

```sh
pnpm install
cp .env.example .env             # then fill in the values, see the comments in the file
docker compose up -d --wait db   # PostGIS database, waits until it accepts connections
pnpm migrate                     # apply the SQL migrations
pnpm dev                         # API and web page together, with live reload
```

The API answers at <http://localhost:3000/api/v1/health> and the web page at
<http://localhost:5173>, which shows the API health badge and the version. Use `localhost`, not
`127.0.0.1`: the API only allows the origin `http://localhost:5173` by default (set with
`WEB_ORIGIN`, see `.env.example`).

| Command             | What it does                                             |
| ------------------- | -------------------------------------------------------- |
| `pnpm dev`          | Runs the API and the web page together, with live reload |
| `pnpm lint`         | ESLint and a Prettier check                              |
| `pnpm typecheck`    | TypeScript in every workspace                            |
| `pnpm build`        | Builds the API and the web app                           |
| `pnpm test`         | Workspace tests, needs the database running              |
| `pnpm test:scripts` | Tests for the release scripts                            |
| `pnpm format`       | Rewrites files with Prettier                             |

### Container images

The API, the web page and the backup job each build into a container image from the repo root.

```sh
docker build --tag mingling-api .
docker build --file Dockerfile.backup --tag mingling-backup .
docker build --file Dockerfile.web --build-arg VITE_API_BASE_URL=http://localhost:3000 --tag mingling-web .
```

`VITE_API_BASE_URL` is the public address of the API. The web build refuses to run without it.

## Contributing

Work happens on a branch and lands through a pull request. CI (lint, typecheck, build, tests) has
to pass before a merge.
