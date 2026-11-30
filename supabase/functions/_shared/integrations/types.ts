export type IntegrationProviderName = 'INSTAGRAM' | 'FACEBOOK' | 'TIKTOK' | 'WHATSAPP' | 'TWILIO';

export interface ProviderCapabilities {
  oauth: boolean;
  refresh: 'access-token' | 'refresh-token' | 'none';
  profile: boolean;
  mediaRead: boolean;
  contentPublishing: 'supported' | 'approval-required' | 'unsupported';
  webhooks: boolean;
}

export interface OAuthTokenSet {
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken?: string;
  refreshTokenExpiresAt?: string;
  scopes: string[];
  providerAccountId?: string;
}

export interface ProviderProfile {
  accountId: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
}

export interface IntegrationProviderService {
  readonly name: IntegrationProviderName;
  readonly capabilities: ProviderCapabilities;
}

export interface OAuthProviderService extends IntegrationProviderService {
  authorizationUrl(state: string): URL;
  exchangeAuthorizationCode(code: string): Promise<OAuthTokenSet>;
  refresh(tokens: OAuthTokenSet): Promise<OAuthTokenSet>;
  profile(accessToken: string): Promise<ProviderProfile>;
}

/** Server-only shape reserved for a future, separately approved Twilio activation. */
export interface TwilioServerConfiguration {
  accountSid: string;
  authToken: string;
  phoneNumber: string;
  messagingServiceSid?: string;
  incomingMessageWebhookUrl?: string;
  deliveryStatusCallbackUrl?: string;
  voiceWebhookUrl?: string;
}
