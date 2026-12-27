# MingLing

MingLing lets people create and find casual, free, "pop up" social moments close to where they are:
a coffee at the park, a pickup game, a body doubling work session. It is built for quick, nearby
meetups rather than organized events.

**Status:** early development. The API and a first web page run on Railway at `app.mingling.social`
and `api.mingling.social`. The first public launch is planned for one neighborhood in Denver.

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
