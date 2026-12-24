# MingLing

MingLing lets people create and find casual, free, "pop up" social moments close to where they are:
a coffee at the park, a pickup game, a body-doubling work session. It is built for quick, nearby
meetups rather than organized events.

**Status:** early development, nothing is deployed yet. The first public launch is planned for one
neighborhood in Denver (ZIP 80231).

## Documentation

- [Design doc](docs/DESIGN.md): what is being built and why, with the tradeoffs behind each decision
- [Build plan](docs/PLAN.md): the pull request sequence and what each one delivers
- [Releasing](docs/RELEASING.md): how versions, the changelog and tags work
- [Changelog](CHANGELOG.md): what changed in each release

## Repository layout

| Path              | What it holds                                                   |
| ----------------- | --------------------------------------------------------------- |
| `apps/api`        | Express API (`/api/v1`), SQL migrations, Kysely database access |
| `apps/web`        | Placeholder, the React app arrives in a later pull request      |
| `packages/shared` | Zod schemas and constants used by both the API and the web app  |
| `scripts`         | Release tooling                                                 |
| `docs`            | Design doc, build plan, release procedure                       |

## Local development

Requires Node 22 (see `.nvmrc`), pnpm (`corepack enable` picks the pinned version) and Docker.

```sh
pnpm install
cp .env.example .env             # then fill in the values, see the comments in the file
docker compose up -d --wait db   # PostGIS database, waits until it accepts connections
pnpm migrate                     # apply the SQL migrations
pnpm --filter @mingling/api dev
```

The API answers at <http://localhost:3000/api/v1/health>.

| Command             | What it does                                |
| ------------------- | ------------------------------------------- |
| `pnpm lint`         | ESLint and a Prettier check                 |
| `pnpm typecheck`    | TypeScript in every workspace               |
| `pnpm build`        | Builds the API                              |
| `pnpm test`         | Workspace tests, needs the database running |
| `pnpm test:scripts` | Tests for the release scripts               |
| `pnpm format`       | Rewrites files with Prettier                |

## Contributing

Work happens on a branch and lands through a pull request. CI (lint, typecheck, build, tests) has
to pass before a merge.
