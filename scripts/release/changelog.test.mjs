import { describe, expect, it } from 'vitest';
import { applyRelease, countEntries, hasVersionHeading, unreleasedGroups } from './changelog.mjs';

const HEADER = '# Changelog\n\nIntro text.\n\n';

const WITH_ENTRIES = `${HEADER}## [Unreleased]

### Added

- Health route that reports the app version
- Version footer on the web page
  with a second line

### Fixed

- Footer overlapping the badge

### Changed

## [0.1.0] - 2026-12-01

### Added

- Older entry
`;

describe('unreleasedGroups', () => {
  it('returns groups that have bullets, keeps continuation lines, drops empty groups', () => {
    const groups = unreleasedGroups(WITH_ENTRIES);

    expect(groups.map((g) => g.name)).toEqual(['Added', 'Fixed']);
    expect(groups[0].lines).toEqual([
      '- Health route that reports the app version',
      '- Version footer on the web page',
      '  with a second line',
    ]);
    expect(countEntries(groups)).toBe(3);
  });

  it('does not count entries from older releases', () => {
    const text = `${HEADER}## [Unreleased]\n\n## [0.1.0] - 2026-12-01\n\n### Added\n\n- Older\n`;

    expect(countEntries(unreleasedGroups(text))).toBe(0);
  });

  it('rejects a missing Unreleased heading, an unknown group and a bullet outside a group', () => {
    expect(() => unreleasedGroups('# Changelog\n')).toThrow(/no "## \[Unreleased\]"/);
    expect(() => unreleasedGroups(`${HEADER}## [Unreleased]\n\n### Misc\n\n- x\n`)).toThrow(
      /Unknown changelog group "Misc"/,
    );
    expect(() => unreleasedGroups(`${HEADER}## [Unreleased]\n\n- loose bullet\n`)).toThrow(
      /outside a group/,
    );
  });

  it('rejects entries that would be silently dropped, "*" and "+" bullets and text without "- "', () => {
    const star = `${HEADER}## [Unreleased]\n\n### Added\n\n* New health route\n\n### Fixed\n\n- Real entry\n`;
    expect(() => unreleasedGroups(star)).toThrow(
      /Use "- " for entries, found: \* New health route/,
    );

    const plus = `${HEADER}## [Unreleased]\n\n### Added\n\n- ok\n+ another\n`;
    expect(() => unreleasedGroups(plus)).toThrow(/Use "- " for entries/);

    const text = `${HEADER}## [Unreleased]\n\n### Fixed\n\nSome sentence instead of an entry\n`;
    expect(() => unreleasedGroups(text)).toThrow(/Group "Fixed" has text but no "- " entry/);
  });
});

describe('applyRelease', () => {
  it('moves the entries under the new version and leaves a fresh empty Unreleased', () => {
    const out = applyRelease(WITH_ENTRIES, '0.2.0', '2026-12-25');

    expect(out).toBe(`${HEADER}## [Unreleased]

## [0.2.0] - 2026-12-25

### Added

- Health route that reports the app version
- Version footer on the web page
  with a second line

### Fixed

- Footer overlapping the badge

## [0.1.0] - 2026-12-01

### Added

- Older entry
`);
  });

  it('works on the first release, when there is no older section', () => {
    const first = `${HEADER}## [Unreleased]\n\n### Added\n\n- First thing\n`;

    expect(applyRelease(first, '0.1.0', '2026-12-25')).toBe(
      `${HEADER}## [Unreleased]\n\n## [0.1.0] - 2026-12-25\n\n### Added\n\n- First thing\n`,
    );
  });

  it('leaves every older section untouched', () => {
    const out = applyRelease(WITH_ENTRIES, '0.2.0', '2026-12-25');

    expect(out.endsWith(WITH_ENTRIES.slice(WITH_ENTRIES.indexOf('## [0.1.0]')))).toBe(true);
  });
});

describe('hasVersionHeading', () => {
  it('finds a released version and not an unreleased or different one', () => {
    expect(hasVersionHeading(WITH_ENTRIES, '0.1.0')).toBe(true);
    expect(hasVersionHeading(WITH_ENTRIES, '0.2.0')).toBe(false);
    expect(hasVersionHeading(WITH_ENTRIES, 'Unreleased')).toBe(false);
  });
});
