import { describe, expect, it } from 'vitest';
import { integrationOutcomeLocation, isOAuthState, normalizeApplicationOrigin, parseApplicationOrigins, resolveApplicationOrigin, validateMetaRedirectUri } from '../../supabase/functions/_shared/integration-origins';

describe('social integration origin configuration', () => {
  it('supports exact local, preview, and production origins together', () => {
    expect(parseApplicationOrigins('http://localhost:3000, https://preview.example.com,https://app.example.com')).toEqual([
      'http://localhost:3000', 'https://preview.example.com', 'https://app.example.com',
    ]);
  });

  it.each([
    'http://192.168.68.110:3001',
    'https://*.vercel.app',
    'https://app.example.com/path',
    'https://user:password@app.example.com',
    'file:///app',
  ])('rejects unsafe application origin %s', value => {
    expect(() => normalizeApplicationOrigin(value)).toThrow();
  });

  it('requires a request origin to be in the exact allowlist', () => {
    const origins = ['http://localhost:3000', 'https://app.example.com'];
    expect(resolveApplicationOrigin('https://app.example.com', origins, true)).toBe('https://app.example.com');
    expect(() => resolveApplicationOrigin('https://other.example.com', origins, true)).toThrow();
    expect(() => resolveApplicationOrigin(null, origins, true)).toThrow();
  });

  it('accepts only the generated 256-bit lowercase-hex OAuth state format', () => {
    expect(isOAuthState('a'.repeat(64))).toBe(true);
    expect(isOAuthState('A'.repeat(64))).toBe(false);
    expect(isOAuthState('a'.repeat(63))).toBe(false);
    expect(isOAuthState(null)).toBe(false);
  });

  it('validates the stable Meta callback and emits only sanitized UI state', () => {
    const callback = 'https://project.supabase.co/functions/v1/social-publisher-callback';
    expect(validateMetaRedirectUri(callback)).toBe(callback);
    expect(() => validateMetaRedirectUri('https://app.example.com/oauth/callback')).toThrow();
    expect(integrationOutcomeLocation('https://app.example.com', 'connected')).toBe('https://app.example.com/app/sales-marketing?integration=instagram&connection=connected');
  });
});
