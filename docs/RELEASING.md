# Releasing

How a version is made. The reasoning behind these choices is in
[DESIGN.md section 9.5](DESIGN.md) and its tradeoffs 6.30 to 6.34.

## The rules

- The root `package.json` `version` is the only place the version is written down.
- Versions are `X.Y.Z`. Each milestone ends with a minor release (`0.1.0` to `0.8.0`), fixes between
  milestones are patch releases, and `1.0.0` is the public launch.
- Every pull request with a user-visible change adds bullets under `## [Unreleased]` in
  [CHANGELOG.md](../CHANGELOG.md), grouped under `### Added`, `### Changed`, `### Deprecated`,
  `### Removed`, `### Fixed` or `### Security`. Tooling and docs-only changes get no entry.
- The release commit is the last commit of the milestone's final pull request. There is no separate
  release pull request, except for `1.0.0`.
- The tag is made after the pull request is merged and the deploy is healthy.
- The script never runs `git add`, `commit`, `push` or `tag`. It prints them and you run them.

## Making a release

On the pull request branch, with everything committed:

```sh
pnpm release --dry-run minor     # shows the version and the entries, writes nothing
pnpm release minor               # edits package.json and CHANGELOG.md
```

`minor` and `patch` bump the current version. An explicit version works too (`pnpm release 1.0.0`).
The script then prints the commands to run, for example:

```sh
git add package.json CHANGELOG.md
git commit -m "Release v0.2.0"
git push -u origin <branch>
```

Merge the pull request and wait for the deploy. Check that `GET /api/v1/health` returns the new
`version`. Then tag the merge commit:

```sh
git switch main
git pull
pnpm release:tag
```

It prints the tag commands, which you run:

```sh
git log -1 --oneline        # confirm this is the merge commit of the release pull request
git tag -a v0.2.0 -m "Release v0.2.0"
git push origin v0.2.0
```

## What the changelog change looks like

Before, on the pull request branch:

```md
## [Unreleased]

### Added

- Health route that reports the app version

### Changed
```

After `pnpm release minor` from `0.1.0` on 2026-12-25:

```md
## [Unreleased]

## [0.2.0] - 2026-12-25

### Added

- Health route that reports the app version
```

Groups without entries are dropped, older releases are left untouched, and `package.json` changes
only in its `version` value.

## When the script refuses

| Message starts with                      | Why                                                                          | What to do                                           |
| ---------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------- |
| `Refusing to release from main`          | A release commit belongs on the pull request branch                          | `git switch` to the branch                           |
| `Detached HEAD`                          | No branch to print the push command for                                      | Check out the branch                                 |
| `Working tree is dirty`                  | The release commit must contain only the version and changelog change        | Commit or stash first                                |
| `vX.Y.Z is in package.json but not tagged` | The previous release was merged and never tagged                           | Do the tagging steps for it first                    |
| `vX.Y.Z is not greater than ...`         | The version would not move forward from the latest tag or the current version | Pick a higher version                               |
| `No entries under [Unreleased]`          | There is nothing to release                                                  | Add changelog entries in the pull request            |
| `Unknown changelog group`, `Entry outside a group`, `Use "- " for entries` or `has text but no "- " entry` | The `[Unreleased]` section does not follow the format, so an entry would be dropped | Fix `CHANGELOG.md` (entries start with `- `) |

`pnpm release:tag` refuses when you are not on `main`, when the working tree has uncommitted changes,
when `CHANGELOG.md` has no section for the version in `package.json`, or when the tag already exists.
The printed `git push` command single-quotes a branch name that contains shell characters.

## Tests

`pnpm test:scripts` runs the tests for the release scripts. They run in CI on every pull request.
