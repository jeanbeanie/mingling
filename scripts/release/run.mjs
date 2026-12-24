import { applyRelease, countEntries, hasVersionHeading, unreleasedGroups } from './changelog.mjs';
import {
  bumpVersion,
  compareVersions,
  isVersion,
  readPackageVersion,
  setPackageVersion,
  tagName,
} from './version.mjs';

export const PACKAGE_PATH = 'package.json';
export const CHANGELOG_PATH = 'CHANGELOG.md';

const USAGE = [
  'Usage: pnpm release <minor|patch|X.Y.Z> [--dry-run]',
  '       pnpm release:tag',
].join('\n');

// deps: readFile(path), writeFile(path, text), git(args), today(), log(line), error(line)
// Paths are relative to the repo root. Returns the process exit code.
export function main(argv, deps) {
  if (argv[0] === 'tag') return argv.length === 1 ? runTag(deps) : fail(deps, USAGE);

  const dryRun = argv.includes('--dry-run');
  const positional = argv.filter((arg) => arg !== '--dry-run');
  const [target] = positional;
  const valid = target === 'minor' || target === 'patch' || isVersion(target ?? '');
  if (positional.length !== 1 || !valid) return fail(deps, USAGE);
  return runRelease({ target, dryRun }, deps);
}

function fail(deps, message) {
  deps.error(message);
  return 1;
}

function listTags(git) {
  return git(['tag', '-l', 'v*'])
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

function highestTag(tags) {
  return tags
    .filter((tag) => isVersion(tag.slice(1)))
    .map((tag) => tag.slice(1))
    .reduce(
      (best, version) => (best === null || compareVersions(version, best) > 0 ? version : best),
      null,
    );
}

function runRelease({ target, dryRun }, deps) {
  const { readFile, writeFile, git, today, log } = deps;

  const branch = git(['branch', '--show-current']).trim();
  if (branch === '') return fail(deps, 'Detached HEAD. Check out the PR branch first.');
  if (branch === 'main') {
    return fail(deps, 'Refusing to release from main. Switch to the PR branch first.');
  }
  if (git(['status', '--porcelain']).trim() !== '') {
    return fail(deps, 'Working tree is dirty. Commit or stash your changes first.');
  }

  const packageText = readFile(PACKAGE_PATH);
  const changelogText = readFile(CHANGELOG_PATH);
  const current = readPackageVersion(packageText);
  const tags = listTags(git);

  // 0.0.0 is the version before the first release, every later one must have been tagged.
  if (current !== '0.0.0' && !tags.includes(tagName(current))) {
    return fail(
      deps,
      `${tagName(current)} is in package.json but not tagged. Tag it first with pnpm release:tag.`,
    );
  }

  const next = target === 'minor' || target === 'patch' ? bumpVersion(current, target) : target;
  const floor = highestTag(tags);
  const latest = floor !== null && compareVersions(floor, current) > 0 ? floor : current;
  if (compareVersions(next, latest) <= 0) {
    return fail(deps, `${tagName(next)} is not greater than ${tagName(latest)}.`);
  }

  const groups = unreleasedGroups(changelogText);
  const count = countEntries(groups);
  if (count === 0) {
    return fail(deps, 'No entries under [Unreleased] in CHANGELOG.md. Nothing to release.');
  }

  // Build both files before the dry run branch, so a preview fails exactly where a real run would.
  const nextPackage = setPackageVersion(packageText, next);
  const nextChangelog = applyRelease(changelogText, next, today());

  log(`Release ${tagName(next)}: version ${current} -> ${next}`);
  log(`Entries under [Unreleased]: ${count}`);
  for (const group of groups) {
    log(`  ${group.name}`);
    for (const line of group.lines.filter((l) => l.startsWith('- '))) log(`    ${line}`);
  }

  if (dryRun) {
    log('Preview only, nothing was written. Run without --dry-run to apply.');
    return 0;
  }

  writeFile(PACKAGE_PATH, nextPackage);
  writeFile(CHANGELOG_PATH, nextChangelog);
  log(`Updated ${PACKAGE_PATH} and ${CHANGELOG_PATH}`);
  log('Run these yourself, the script does not run git:');
  log(`  git add ${PACKAGE_PATH} ${CHANGELOG_PATH}`);
  log(`  git commit -m "Release ${tagName(next)}"`);
  log(`  git push -u origin ${pushTarget(branch)}`);
  log(
    'After the PR is merged and the deploy is healthy: git switch main, git pull, pnpm release:tag.',
  );
  return 0;
}

// Git allows branch names with shell metacharacters (`feat/x;id`). The commands this script prints
// are meant to be pasted, so anything outside a safe set is single-quoted.
function shellQuote(text) {
  return /^[A-Za-z0-9._/@:+-]+$/.test(text) ? text : `'${text.replaceAll("'", "'\\''")}'`;
}

// A leading `+` makes git read the argument as a force push of that name. `HEAD:refs/heads/<name>`
// names the destination explicitly, and the `+` is then just part of the branch name.
function pushTarget(branch) {
  return branch.startsWith('+') ? shellQuote(`HEAD:refs/heads/${branch}`) : shellQuote(branch);
}

function runTag(deps) {
  const { readFile, git, log } = deps;

  const branch = git(['branch', '--show-current']).trim();
  if (branch !== 'main') {
    return fail(
      deps,
      'Tag from main, on the merge commit. Run git switch main and git pull first.',
    );
  }
  // `git tag` marks HEAD, so uncommitted edits to package.json would name the wrong release.
  if (git(['status', '--porcelain']).trim() !== '') {
    return fail(deps, 'Working tree is dirty. Commit or stash your changes first.');
  }

  const version = readPackageVersion(readFile(PACKAGE_PATH));
  const tag = tagName(version);
  if (!hasVersionHeading(readFile(CHANGELOG_PATH), version)) {
    return fail(
      deps,
      `CHANGELOG.md has no "## [${version}] - date" section. Nothing was released.`,
    );
  }
  if (listTags(git).includes(tag)) return fail(deps, `Tag ${tag} already exists.`);

  log('Run these yourself, the script does not run git:');
  log('  git log -1 --oneline');
  log('  # confirm the last commit is the merge commit of the release PR');
  log(`  git tag -a ${tag} -m "Release ${tag}"`);
  log(`  git push origin ${tag}`);
  return 0;
}
