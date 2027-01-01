import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

const base = { DATABASE_URL: 'postgres://u:p@localhost:5432/db' };

describe('loadConfig WEB_ORIGIN', () => {
  it('requires WEB_ORIGIN in production', () => {
    expect(() => loadConfig({ ...base, NODE_ENV: 'production' })).toThrow(/WEB_ORIGIN/);
  });

  it('defaults to the local web origin outside production', () => {
    expect(loadConfig(base).webOrigin).toBe('http://localhost:5173');
    expect(loadConfig({ ...base, NODE_ENV: 'development' }).webOrigin).toBe(
      'http://localhost:5173',
    );
  });

  it('treats a blank value as unset', () => {
    expect(loadConfig({ ...base, WEB_ORIGIN: '  ' }).webOrigin).toBe('http://localhost:5173');
    expect(() => loadConfig({ ...base, NODE_ENV: 'production', WEB_ORIGIN: '' })).toThrow(
      /WEB_ORIGIN/,
    );
  });

  it('returns a valid production origin unchanged', () => {
    const config = loadConfig({
      ...base,
      NODE_ENV: 'production',
      WEB_ORIGIN: 'https://app.mingling.social',
    });
    expect(config.webOrigin).toBe('https://app.mingling.social');
  });

  it.each(['https://app.mingling.social/', 'https://app.mingling.social/x'])(
    'rejects %s because it is not a bare origin',
    (value) => {
      expect(() => loadConfig({ ...base, NODE_ENV: 'production', WEB_ORIGIN: value })).toThrow(
        /WEB_ORIGIN must be a bare origin such as https:\/\/app\.mingling\.social/,
      );
    },
  );
});

describe('loadConfig DATABASE_URL', () => {
  it('is required', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL is required/);
  });

  it('treats a blank value as unset', () => {
    expect(() => loadConfig({ DATABASE_URL: '   ' })).toThrow(/DATABASE_URL/);
  });

  it('returns the value unchanged', () => {
    expect(loadConfig(base).databaseUrl).toBe(base.DATABASE_URL);
  });
});

describe('loadConfig COOKIE_DOMAIN', () => {
  it('is undefined when unset or blank', () => {
    expect(loadConfig(base).cookieDomain).toBeUndefined();
    expect(loadConfig({ ...base, COOKIE_DOMAIN: '  ' }).cookieDomain).toBeUndefined();
  });

  it('returns a bare domain unchanged', () => {
    expect(loadConfig({ ...base, COOKIE_DOMAIN: 'mingling.social' }).cookieDomain).toBe(
      'mingling.social',
    );
  });

  it.each(['.mingling.social', 'https://mingling.social', 'mingling.social:443'])(
    'rejects %s',
    (value) => {
      expect(() => loadConfig({ ...base, COOKIE_DOMAIN: value })).toThrow(/COOKIE_DOMAIN/);
    },
  );
});
