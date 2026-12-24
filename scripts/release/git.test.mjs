import { describe, expect, it } from 'vitest';
import { assertReadOnlyGit } from './git.mjs';

describe('assertReadOnlyGit', () => {
  it('allows the three read only calls the script needs', () => {
    expect(() => assertReadOnlyGit(['status', '--porcelain'])).not.toThrow();
    expect(() => assertReadOnlyGit(['branch', '--show-current'])).not.toThrow();
    expect(() => assertReadOnlyGit(['tag', '-l', 'v*'])).not.toThrow();
  });

  it('blocks everything else, including every call that changes history or the working tree', () => {
    const writes = [
      ['add', 'package.json'],
      ['commit', '-m', 'Release v0.1.0'],
      ['push', 'origin', 'main'],
      ['tag', '-a', 'v0.1.0', '-m', 'x'],
      ['tag', '-d', 'v0.1.0'],
      ['tag', '-l', '-d', 'v0.1.0'],
      ['branch', '-D', 'x'],
      ['checkout', 'main'],
      ['status'],
      ['status', '--short'],
      ['branch', '--delete'],
      ['branch', '--list'],
    ];
    for (const args of writes) {
      expect(() => assertReadOnlyGit(args), args.join(' ')).toThrow(/Blocked git call/);
    }
  });
});
