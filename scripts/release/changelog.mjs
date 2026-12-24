// CHANGELOG.md follows Keep a Changelog: `## [Unreleased]` on top, then `## [X.Y.Z] - date`
// sections newest first. Entries are bullets grouped under `### Added` and the like.
const UNRELEASED = '## [Unreleased]';
const GROUPS = ['Added', 'Changed', 'Deprecated', 'Removed', 'Fixed', 'Security'];

function isBlank(line) {
  return line.trim() === '';
}

function trimBlankEdges(lines) {
  let start = 0;
  let end = lines.length;
  while (start < end && isBlank(lines[start])) start++;
  while (end > start && isBlank(lines[end - 1])) end--;
  return lines.slice(start, end);
}

// Splits the file around the Unreleased section.
function splitUnreleased(changelogText) {
  const lines = changelogText.split('\n');
  const start = lines.findIndex((line) => line.trimEnd() === UNRELEASED);
  if (start === -1) throw new Error(`CHANGELOG.md has no "${UNRELEASED}" heading`);
  let end = lines.findIndex((line, i) => i > start && line.startsWith('## '));
  if (end === -1) end = lines.length;
  return {
    before: lines.slice(0, start),
    body: lines.slice(start + 1, end),
    after: lines.slice(end),
  };
}

// Returns the groups under Unreleased that have at least one bullet, in file order.
// Empty groups are dropped. A bullet outside a group or a group name that is not a Keep a
// Changelog one is an error, so a mistake is caught here and not shipped in a release.
export function unreleasedGroups(changelogText) {
  const { body } = splitUnreleased(changelogText);
  const groups = [];
  let current = null;
  for (const line of body) {
    const heading = /^### (.+?)\s*$/.exec(line);
    if (heading) {
      if (!GROUPS.includes(heading[1])) {
        throw new Error(`Unknown changelog group "${heading[1]}", use: ${GROUPS.join(', ')}`);
      }
      current = { name: heading[1], lines: [] };
      groups.push(current);
    } else if (line.startsWith('- ') && current === null) {
      throw new Error(`Entry outside a group under ${UNRELEASED}: ${line}`);
    } else if (current !== null) {
      current.lines.push(line);
    } else if (!isBlank(line)) {
      throw new Error(`Unexpected text under ${UNRELEASED}: ${line}`);
    }
  }
  return groups
    .map((group) => ({ name: group.name, lines: trimBlankEdges(group.lines) }))
    .map((group) => {
      // Only "- " entries are read, so anything else in a group would be dropped without a word.
      const other = group.lines.find((line) => /^[*+] /.test(line));
      if (other) throw new Error(`Use "- " for entries, found: ${other}`);
      const hasEntry = group.lines.some((line) => line.startsWith('- '));
      if (group.lines.length > 0 && !hasEntry) {
        throw new Error(`Group "${group.name}" has text but no "- " entry: ${group.lines[0]}`);
      }
      return group;
    })
    .filter((group) => group.lines.length > 0);
}

export function countEntries(groups) {
  return groups.reduce(
    (total, group) => total + group.lines.filter((line) => line.startsWith('- ')).length,
    0,
  );
}

export function hasVersionHeading(changelogText, version) {
  const prefix = `## [${version}] - `;
  return changelogText.split('\n').some((line) => line.startsWith(prefix));
}

// Moves the Unreleased entries under `## [version] - date` and leaves a fresh empty Unreleased.
export function applyRelease(changelogText, version, isoDate) {
  const groups = unreleasedGroups(changelogText);
  const { before, after } = splitUnreleased(changelogText);

  const released = [`## [${version}] - ${isoDate}`];
  for (const group of groups) released.push('', `### ${group.name}`, '', ...group.lines);

  const head = trimBlankEdges(before);
  const tail = trimBlankEdges(after);
  const out = [
    ...(head.length > 0 ? [...head, ''] : []),
    UNRELEASED,
    '',
    ...released,
    ...(tail.length > 0 ? ['', ...tail] : []),
  ];
  return `${out.join('\n')}\n`;
}
