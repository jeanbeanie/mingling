import { describe, expect, it } from 'vitest';
import { assertReadOnlyGit } from './git.mjs';
import { main } from './run.mjs';

const PACKAGE = (version) =>
  `{\n  "name": "mingling",\n  "version": "${version}",\n  "private": true\n}\n`;

const CHANGELOG = `# Changelog

## [Unreleased]

### Added

- Health route
- Version footer

### Fixed

- Footer overlap

## [0.1.0] - 2026-12-01

### Added

- Older entry
`;

const EMPTY_CHANGELOG =
  '# Changelog\n\n## [Unreleased]\n\n## [0.1.0] - 2026-12-01\n\n### Added\n\n- Older\n';

// Fake repo. `git` goes through the real read only allowlist, so a script that tried to run a
// write command would throw here too.
function setup({
  version = '0.1.0',
  changelog = CHANGELOG,
  branch = 'feat/release',
  dirty = false,
  tags = ['v0.1.0'],
  packageText = null,
} = {}) {
  const files = { 'package.json': packageText ?? PACKAGE(version), 'CHANGELOG.md': changelog };
  const out = { writes: [], logs: [], errors: [], gitCalls: [] };
  const deps = {
    readFile: (path) => files[path],
    writeFile: (path, text) => {
      out.writes.push(path);
      files[path] = text;
    },
    git: (args) => {
      assertReadOnlyGit(args);
      out.gitCalls.push(args.join(' '));
      if (args[0] === 'branch') return `${branch}\n`;
      if (args[0] === 'status') return dirty ? ' M file.txt\n' : '';
      return tags.map((t) => `${t}\n`).join('');
    },
    today: () => '2026-12-25',
    log: (line) => out.logs.push(line),
    error: (line) => out.errors.push(line),
  };
  return { files, out, deps };
}

describe('pnpm release', () => {
  it('bumps minor, moves the entries and prints the git commands without running them', () => {
    const { files, out, deps } = setup();

    expect(main(['minor'], deps)).toBe(0);

    expect(JSON.parse(files['package.json']).version).toBe('0.2.0');
    expect(files['CHANGELOG.md']).toContain(
      '## [Unreleased]\n\n## [0.2.0] - 2026-12-25\n\n### Added',
    );
    expect(files['CHANGELOG.md']).toContain('## [0.1.0] - 2026-12-01');
    const printed = out.logs.join('\n');
    expect(printed).toContain('git add package.json CHANGELOG.md');
    expect(printed).toContain('git commit -m "Release v0.2.0"');
    expect(printed).toContain('git push -u origin feat/release');
    expect(out.gitCalls.every((call) => /^(status|branch|tag)/.test(call))).toBe(true);
  });

  it('bumps patch, and accepts an explicit version for the launch', () => {
    const patch = setup();
    expect(main(['patch'], patch.deps)).toBe(0);
    expect(JSON.parse(patch.files['package.json']).version).toBe('0.1.1');

    const launch = setup({ version: '0.8.0', tags: ['v0.8.0'] });
    expect(main(['1.0.0'], launch.deps)).toBe(0);
    expect(JSON.parse(launch.files['package.json']).version).toBe('1.0.0');
  });

  it('prints a qualified refspec for a branch starting with +, which git reads as a force push', () => {
    const { out, deps } = setup({ branch: '+main' });

    expect(main(['minor'], deps)).toBe(0);

    expect(out.logs).toContain('  git push -u origin HEAD:refs/heads/+main');
    expect(out.logs.join('\n')).not.toMatch(/origin \+main/);
  });

  it('single-quotes a branch name with shell characters in the printed push command', () => {
    const unsafe = setup({ branch: 'feat/x;id' });
    expect(main(['minor'], unsafe.deps)).toBe(0);
    expect(unsafe.out.logs).toContain("  git push -u origin 'feat/x;id'");

    const quote = setup({ branch: "feat/it's" });
    expect(main(['minor'], quote.deps)).toBe(0);
    expect(quote.out.logs).toContain("  git push -u origin 'feat/it'\\''s'");

    const plain = setup({ branch: 'feat/release-1.2' });
    expect(main(['minor'], plain.deps)).toBe(0);
    expect(plain.out.logs).toContain('  git push -u origin feat/release-1.2');
  });

  it('allows the first release from 0.0.0 with no tags yet', () => {
    const { files, deps } = setup({ version: '0.0.0', tags: [] });

    expect(main(['minor'], deps)).toBe(0);
    expect(JSON.parse(files['package.json']).version).toBe('0.1.0');
  });

  it('--dry-run fails where the real run would, instead of reporting a false success', () => {
    const nested = '{\n  "config": {\n    "version": "9.9.9"\n  },\n  "version": "0.1.0"\n}\n';
    for (const argv of [['--dry-run', 'minor'], ['minor']]) {
      const { files, out, deps } = setup({ packageText: nested });
      const before = { ...files };

      expect(() => main(argv, deps), argv.join(' ')).toThrow(/Could not set the version/);

      expect(out.writes).toEqual([]);
      expect(files).toEqual(before);
    }
  });

  it('--dry-run prints the plan and writes nothing', () => {
    const { files, out, deps } = setup();
    const before = { ...files };

    expect(main(['--dry-run', 'minor'], deps)).toBe(0);
    expect(main(['minor', '--dry-run'], deps)).toBe(0);

    expect(out.writes).toEqual([]);
    expect(files).toEqual(before);
    expect(out.logs.join('\n')).toContain('Release v0.2.0: version 0.1.0 -> 0.2.0');
    expect(out.logs.join('\n')).toContain('Entries under [Unreleased]: 3');
  });

  describe('refuses', () => {
    function expectRefusal(options, argv, message) {
      const { files, out, deps } = setup(options);
      const before = { ...files };

      expect(main(argv, deps)).toBe(1);

      expect(out.errors.join('\n')).toMatch(message);
      expect(out.writes).toEqual([]);
      expect(files).toEqual(before);
    }

    it('on main', () => expectRefusal({ branch: 'main' }, ['minor'], /from main/));
    it('on a detached HEAD', () => expectRefusal({ branch: '' }, ['minor'], /Detached HEAD/));
    it('with a dirty working tree', () => expectRefusal({ dirty: true }, ['minor'], /dirty/));

    it('when the version is not greater than the latest tag', () => {
      expectRefusal(
        { tags: ['v0.1.0', 'v0.3.0'] },
        ['patch'],
        /v0\.1\.1 is not greater than v0\.3\.0/,
      );
    });

    it('when an explicit version is not greater than the current one', () => {
      expectRefusal({}, ['0.1.0'], /v0\.1\.0 is not greater than v0\.1\.0/);
      expectRefusal({}, ['0.0.9'], /not greater than v0\.1\.0/);
    });

    it('when Unreleased has no entries', () => {
      expectRefusal({ changelog: EMPTY_CHANGELOG }, ['minor'], /No entries under \[Unreleased\]/);
    });

    it('when the current version in package.json was never tagged', () => {
      expectRefusal({ tags: [] }, ['minor'], /v0\.1\.0 is in package\.json but not tagged/);
    });

    it('a bad argument', () => {
      for (const argv of [[], ['major'], ['1.0'], ['minor', 'patch'], ['v1.0.0']]) {
        expectRefusal({}, argv, /Usage:/);
      }
    });
  });
});

describe('pnpm release:tag', () => {
  const RELEASED = CHANGELOG.replace(
    '## [Unreleased]\n',
    '## [Unreleased]\n\n## [0.2.0] - 2026-12-25\n',
  );

  it('prints the tag commands for the version in package.json without running them', () => {
    const { out, deps } = setup({ version: '0.2.0', changelog: RELEASED, branch: 'main' });

    expect(main(['tag'], deps)).toBe(0);

    const printed = out.logs.join('\n');
    expect(printed).toContain('git tag -a v0.2.0 -m "Release v0.2.0"');
    expect(printed).toContain('git push origin v0.2.0');
    expect(out.writes).toEqual([]);
  });

  it('refuses off main, without a changelog section, or when the tag exists', () => {
    const cases = [
      [{ version: '0.2.0', changelog: RELEASED, branch: 'feat/x' }, /Tag from main/],
      [
        { version: '0.2.0', changelog: CHANGELOG, branch: 'main' },
        /no "## \[0\.2\.0\] - date" section/,
      ],
      [
        { version: '0.1.0', changelog: RELEASED.replace('0.2.0', '0.1.0'), branch: 'main' },
        /already exists/,
      ],
      [
        { version: '0.2.0', changelog: RELEASED, branch: 'main', dirty: true },
        /Working tree is dirty/,
      ],
    ];
    for (const [options, message] of cases) {
      const { out, deps } = setup(options);

      expect(main(['tag'], deps)).toBe(1);

      expect(out.errors.join('\n')).toMatch(message);
      expect(out.logs).toEqual([]);
    }
  });
});
