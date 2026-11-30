import { numericId } from '../instagram.ts';
import type { OAuthProviderService, OAuthTokenSet, ProviderCapabilities, ProviderProfile } from './types.ts';

export const META_INSTAGRAM_SCOPES = ['instagram_business_basic', 'instagram_business_content_publish'] as const;

export interface MetaInstagramConfiguration {
  appId: string;
  appSecret: string;
  redirectUri: string;
  apiVersion: string;
}

export class MetaInstagramOAuthService implements OAuthProviderService {
  readonly name = 'INSTAGRAM' as const;
  readonly capabilities: ProviderCapabilities = {
    oauth: true,
    refresh: 'access-token',
    profile: true,
    mediaRead: true,
    contentPublishing: 'supported',
    webhooks: false,
  };

  constructor(private readonly config: MetaInstagramConfiguration, private readonly request: typeof fetch = fetch) {
    if (!/^v\d+\.\d+$/.test(config.apiVersion)) throw new Error('An explicit supported Meta API version is required.');
  }

  authorizationUrl(state: string): URL {
    const url = new URL('https://www.instagram.com/oauth/authorize');
    url.search = new URLSearchParams({
      client_id: this.config.appId,
      redirect_uri: this.config.redirectUri,
      response_type: 'code',
      scope: META_INSTAGRAM_SCOPES.join(','),
      state,
      enable_fb_login: '0',
      force_authentication: '1',
    }).toString();
    return url;
  }

  async exchangeAuthorizationCode(code: string): Promise<OAuthTokenSet> {
    const shortResponse = await this.request('https://api.instagram.com/oauth/access_token', {
      method: 'POST',
      body: new URLSearchParams({
        client_id: this.config.appId,
        client_secret: this.config.appSecret,
        grant_type: 'authorization_code',
        redirect_uri: this.config.redirectUri,
        code,
      }),
      signal: AbortSignal.timeout(20_000),
    });
    const short = await shortResponse.json().catch(() => ({}));
    if (!shortResponse.ok || typeof short.access_token !== 'string') {
      throw new Error('Instagram did not authorize the connection.');
    }

    const tokenUrl = new URL('https://graph.instagram.com/access_token');
    tokenUrl.search = new URLSearchParams({
      grant_type: 'ig_exchange_token',
      client_secret: this.config.appSecret,
      access_token: short.access_token,
    }).toString();
    const tokenResponse = await this.request(tokenUrl, { signal: AbortSignal.timeout(20_000) });
    const token = await tokenResponse.json().catch(() => ({}));
    if (!tokenResponse.ok || typeof token.access_token !== 'string' || !Number.isFinite(token.expires_in)) {
      throw new Error('Could not secure a long-lived Instagram connection.');
    }
    return {
      accessToken: token.access_token,
      accessTokenExpiresAt: new Date(Date.now() + Number(token.expires_in) * 1000).toISOString(),
      scopes: [...META_INSTAGRAM_SCOPES],
      providerAccountId: short.user_id ? numericId(short.user_id) : undefined,
    };
  }

  async refresh(tokens: OAuthTokenSet): Promise<OAuthTokenSet> {
    const refreshUrl = new URL('https://graph.instagram.com/refresh_access_token');
    refreshUrl.search = new URLSearchParams({ grant_type: 'ig_refresh_token', access_token: tokens.accessToken }).toString();
    const response = await this.request(refreshUrl, { signal: AbortSignal.timeout(15_000) });
    const refreshed = await response.json().catch(() => ({}));
    if (!response.ok || typeof refreshed.access_token !== 'string' || !Number.isFinite(refreshed.expires_in)) {
      throw new Error('Instagram connection refresh failed. Reconnect the account.');
    }
    return {
      ...tokens,
      accessToken: refreshed.access_token,
      accessTokenExpiresAt: new Date(Date.now() + Number(refreshed.expires_in) * 1000).toISOString(),
    };
  }

  async profile(accessToken: string): Promise<ProviderProfile> {
    const response = await this.request(`https://graph.instagram.com/${this.config.apiVersion}/me?fields=user_id,username,name`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(20_000),
    });
    const profile = await response.json().catch(() => ({}));
    if (!response.ok || typeof profile.username !== 'string') throw new Error('Instagram account details are unavailable.');
    return {
      accountId: numericId(profile.user_id ?? profile.id),
      username: profile.username,
      displayName: typeof profile.name === 'string' && profile.name.trim() ? profile.name.trim() : profile.username,
    };
  }
}
