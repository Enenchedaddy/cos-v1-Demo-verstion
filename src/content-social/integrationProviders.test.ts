import { describe, expect, it, vi } from 'vitest';
import { META_INSTAGRAM_SCOPES, MetaInstagramOAuthService } from '../../supabase/functions/_shared/integrations/meta-instagram';
import { TikTokOAuthService } from '../../supabase/functions/_shared/integrations/tiktok';

describe('Meta Instagram OAuth provider', () => {
  const config = {
    appId: 'synthetic-app-id', appSecret: 'synthetic-app-secret', apiVersion: 'v26.0',
    redirectUri: 'https://project.supabase.co/functions/v1/social-publisher-callback',
  };

  it('preserves the approved Instagram Login flow and exact callback', () => {
    const url = new MetaInstagramOAuthService(config).authorizationUrl('a'.repeat(64));
    expect(url.origin + url.pathname).toBe('https://www.instagram.com/oauth/authorize');
    expect(url.searchParams.get('redirect_uri')).toBe(config.redirectUri);
    expect(url.searchParams.get('scope')).toBe(META_INSTAGRAM_SCOPES.join(','));
    expect(url.searchParams.get('state')).toBe('a'.repeat(64));
  });

  it('exchanges codes server-side and sends profile tokens in authorization headers', async () => {
    const request = vi.fn()
      .mockResolvedValueOnce(Response.json({ access_token: 'synthetic-short-token', user_id: '123' }))
      .mockResolvedValueOnce(Response.json({ access_token: 'synthetic-long-token', expires_in: 5_184_000 }))
      .mockResolvedValueOnce(Response.json({ user_id: '123', username: 'cos_test', name: 'COS Test' }));
    const provider = new MetaInstagramOAuthService(config, request);
    const tokens = await provider.exchangeAuthorizationCode('synthetic-code');
    expect(tokens.accessToken).toBe('synthetic-long-token');
    expect(tokens.scopes).toEqual([...META_INSTAGRAM_SCOPES]);
    expect(String(request.mock.calls[0][0])).not.toContain(config.appSecret);
    expect(String(request.mock.calls[1][0])).not.toContain('synthetic-long-token');
    await expect(provider.profile(tokens.accessToken)).resolves.toMatchObject({ accountId: '123', username: 'cos_test', displayName: 'COS Test' });
    expect(request.mock.calls[2][1]?.headers).toEqual({ Authorization: 'Bearer synthetic-long-token' });
  });

  it('returns a sanitized failure when Meta rejects a code', async () => {
    const request = vi.fn().mockResolvedValue(Response.json({ error_message: 'sensitive provider detail' }, { status: 400 }));
    await expect(new MetaInstagramOAuthService(config, request).exchangeAuthorizationCode('rejected-code'))
      .rejects.toThrow('Instagram did not authorize the connection.');
  });
});

describe('inactive TikTok provider preparation', () => {
  const config = {
    clientKey: 'synthetic-client-key', clientSecret: 'synthetic-client-secret',
    redirectUri: 'https://api.example.com/functions/v1/integration-callback', scopes: ['user.info.basic', 'video.list'],
  };

  it('uses the current Login Kit v2 authorization flow with isolated credentials', () => {
    const provider = new TikTokOAuthService(config);
    const url = provider.authorizationUrl('csrf-state');
    expect(url.origin + url.pathname).toBe('https://www.tiktok.com/v2/auth/authorize/');
    expect(url.searchParams.get('client_key')).toBe(config.clientKey);
    expect(url.searchParams.get('redirect_uri')).toBe(config.redirectUri);
    expect(provider.capabilities.contentPublishing).toBe('approval-required');
  });

  it('retains access and rotating refresh token metadata server-side', async () => {
    const request = vi.fn().mockResolvedValue(Response.json({
      access_token: 'synthetic-access-token', refresh_token: 'synthetic-refresh-token', open_id: 'open-id',
      expires_in: 7200, refresh_expires_in: 15_552_000, scope: 'user.info.basic,video.list',
    }));
    const tokens = await new TikTokOAuthService(config, request).exchangeAuthorizationCode('synthetic-code');
    expect(tokens).toMatchObject({ accessToken: 'synthetic-access-token', refreshToken: 'synthetic-refresh-token', providerAccountId: 'open-id' });
    expect(String(request.mock.calls[0][0])).toBe('https://open.tiktokapis.com/v2/oauth/token/');
  });
});
