import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

describe('loadConfig WEB_ORIGIN', () => {
  it('requires WEB_ORIGIN in production', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/WEB_ORIGIN/);
  });

  it('defaults to the local web origin outside production', () => {
    expect(loadConfig({}).webOrigin).toBe('http://localhost:5173');
    expect(loadConfig({ NODE_ENV: 'development' }).webOrigin).toBe('http://localhost:5173');
  });

  it('treats a blank value as unset', () => {
    expect(loadConfig({ WEB_ORIGIN: '  ' }).webOrigin).toBe('http://localhost:5173');
    expect(() => loadConfig({ NODE_ENV: 'production', WEB_ORIGIN: '' })).toThrow(/WEB_ORIGIN/);
  });

  it('returns a valid production origin unchanged', () => {
    const config = loadConfig({
      NODE_ENV: 'production',
      WEB_ORIGIN: 'https://app.mingling.social',
    });
    expect(config.webOrigin).toBe('https://app.mingling.social');
  });

  it.each(['https://app.mingling.social/', 'https://app.mingling.social/x'])(
    'rejects %s because it is not a bare origin',
    (value) => {
      expect(() => loadConfig({ NODE_ENV: 'production', WEB_ORIGIN: value })).toThrow(
        /WEB_ORIGIN must be a bare origin such as https:\/\/app\.mingling\.social/,
      );
    },
  );
});
