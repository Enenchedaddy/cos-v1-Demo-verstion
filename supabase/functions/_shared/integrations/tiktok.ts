import type { OAuthProviderService, OAuthTokenSet, ProviderCapabilities, ProviderProfile } from './types.ts';

export interface TikTokConfiguration {
  clientKey: string;
  clientSecret: string;
  redirectUri: string;
  scopes: string[];
}

/**
 * Configuration-gated TikTok Login Kit adapter. It is deliberately not routed from
 * COS until credentials, products, scopes, schema support, and app review are approved.
 */
export class TikTokOAuthService implements OAuthProviderService {
  readonly name = 'TIKTOK' as const;
  readonly capabilities: ProviderCapabilities = {
    oauth: true,
    refresh: 'refresh-token',
    profile: true,
    mediaRead: true,
    contentPublishing: 'approval-required',
    webhooks: false,
  };

  constructor(private readonly config: TikTokConfiguration, private readonly request: typeof fetch = fetch) {}

  authorizationUrl(state: string): URL {
    const url = new URL('https://www.tiktok.com/v2/auth/authorize/');
    url.search = new URLSearchParams({
      client_key: this.config.clientKey,
      response_type: 'code',
      scope: this.config.scopes.join(','),
      redirect_uri: this.config.redirectUri,
      state,
    }).toString();
    return url;
  }

  async exchangeAuthorizationCode(code: string): Promise<OAuthTokenSet> {
    return this.tokenRequest({ code, grant_type: 'authorization_code', redirect_uri: this.config.redirectUri });
  }

  async refresh(tokens: OAuthTokenSet): Promise<OAuthTokenSet> {
    if (!tokens.refreshToken) throw new Error('TikTok refresh token is unavailable. Reconnect the account.');
    return this.tokenRequest({ refresh_token: tokens.refreshToken, grant_type: 'refresh_token' });
  }

  async revoke(accessToken: string): Promise<void> {
    const response = await this.request('https://open.tiktokapis.com/v2/oauth/revoke/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_key: this.config.clientKey, client_secret: this.config.clientSecret, token: accessToken }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error('TikTok token revocation failed.');
  }

  async profile(accessToken: string): Promise<ProviderProfile> {
    const response = await this.request('https://open.tiktokapis.com/v2/user/info/?fields=open_id,union_id,avatar_url,display_name', {
      headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(20_000),
    });
    const payload = await response.json().catch(() => ({}));
    const user = payload.data?.user;
    if (!response.ok || typeof user?.open_id !== 'string' || typeof user?.display_name !== 'string') throw new Error('TikTok account details are unavailable.');
    return { accountId: user.open_id, username: user.display_name, displayName: user.display_name, avatarUrl: user.avatar_url };
  }

  async videos(accessToken: string, cursor?: number): Promise<Record<string, unknown>> {
    const response = await this.request('https://open.tiktokapis.com/v2/video/list/?fields=id,title,video_description,duration,cover_image_url,embed_link,share_url', {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ max_count: 20, ...(cursor === undefined ? {} : { cursor }) }),
      signal: AbortSignal.timeout(20_000),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.error?.code) throw new Error('TikTok videos are unavailable for the granted scopes.');
    return payload;
  }

  private async tokenRequest(input: Record<string, string>): Promise<OAuthTokenSet> {
    const response = await this.request('https://open.tiktokapis.com/v2/oauth/token/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_key: this.config.clientKey, client_secret: this.config.clientSecret, ...input }),
      signal: AbortSignal.timeout(20_000),
    });
    const token = await response.json().catch(() => ({}));
    if (!response.ok || typeof token.access_token !== 'string' || typeof token.refresh_token !== 'string' || typeof token.open_id !== 'string') {
      throw new Error('TikTok did not authorize the connection.');
    }
    return {
      accessToken: token.access_token,
      refreshToken: token.refresh_token,
      accessTokenExpiresAt: new Date(Date.now() + Number(token.expires_in) * 1000).toISOString(),
      refreshTokenExpiresAt: new Date(Date.now() + Number(token.refresh_expires_in) * 1000).toISOString(),
      scopes: String(token.scope ?? '').split(',').map((scope: string) => scope.trim()).filter(Boolean),
      providerAccountId: token.open_id,
    };
  }
}
