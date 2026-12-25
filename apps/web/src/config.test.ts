import { describe, expect, it } from 'vitest';
import { healthUrl } from './config';

describe('healthUrl', () => {
  it('joins the base and the health route without a double slash', () => {
    expect(healthUrl('https://api.test')).toBe('https://api.test/api/v1/health');
    expect(healthUrl('https://api.test/')).toBe('https://api.test/api/v1/health');
  });
});
