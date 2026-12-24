import { describe, expect, it } from 'vitest';
import {
  bumpVersion,
  compareVersions,
  isVersion,
  readPackageVersion,
  setPackageVersion,
} from './version.mjs';

describe('versions', () => {
  it('bumps minor and resets patch, bumps patch and keeps minor', () => {
    expect(bumpVersion('0.1.4', 'minor')).toBe('0.2.0');
    expect(bumpVersion('0.2.0', 'patch')).toBe('0.2.1');
    expect(() => bumpVersion('0.2.0', 'major')).toThrow(/Unknown bump/);
  });

  it('compares numerically, not as text', () => {
    expect(compareVersions('0.10.0', '0.9.0')).toBe(1);
    expect(compareVersions('1.0.0', '0.99.99')).toBe(1);
    expect(compareVersions('0.2.0', '0.2.0')).toBe(0);
  });

  it('accepts only plain X.Y.Z', () => {
    for (const bad of ['1.0', 'v1.0.0', '1.0.0-rc1', '01.0.0', '']) {
      expect(isVersion(bad), bad).toBe(false);
    }
    expect(isVersion('1.0.0')).toBe(true);
  });
});

describe('package.json version field', () => {
  const text = '{\n  "name": "x",\n  "version": "0.0.0",\n  "scripts": { "v": "1.2.3" }\n}\n';

  it('rewrites only the version value and keeps the rest byte for byte', () => {
    expect(setPackageVersion(text, '0.1.0')).toBe(text.replace('"0.0.0"', '"0.1.0"'));
  });

  it('reads the version and rejects a package.json without a valid one', () => {
    expect(readPackageVersion(text)).toBe('0.0.0');
    expect(() => readPackageVersion('{"version":"abc"}')).toThrow();
    expect(() => setPackageVersion('{"name":"x"}', '0.1.0')).toThrow(/No version field/);
  });

  it('refuses to write when the first match is not the real top level field', () => {
    const tricky =
      '{\n  "scripts": {\n    "x": {\n      "version": "9.9.9"\n    }\n  },\n  "version": "0.0.0"\n}\n';
    expect(() => setPackageVersion(tricky, '0.1.0')).toThrow(/Could not set the version/);
  });
});
