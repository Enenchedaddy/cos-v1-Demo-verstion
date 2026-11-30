import { configuration, metaConfiguration, PublicError, serverClient, service } from '../_shared/publisher-runtime.ts';
import { integrationOutcomeLocation, isOAuthState, resolveApplicationOrigin } from '../_shared/integration-origins.ts';
import { sha256 } from '../_shared/instagram.ts';
import { MetaInstagramOAuthService } from '../_shared/integrations/meta-instagram.ts';

const callbackHeaders = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };

Deno.serve(async req => {
  let returnOrigin: string | undefined;
  try {
    const config = configuration();
    if (req.method !== 'GET') return new Response('Method not allowed', { status: 405 });
    const url = new URL(req.url);
    const state = url.searchParams.get('state');
    if (!isOAuthState(state)) throw new PublicError('Connection state is invalid.');

    const stateHash = await sha256(state);
    const { data: stateResult, error: stateError } = await serverClient().rpc('cs_publisher_consume_oauth_state', { p_state_hash: stateHash });
    if (stateError || typeof stateResult !== 'string') throw new PublicError('Connection request expired or already used.');
    returnOrigin = resolveApplicationOrigin(stateResult, config.appOrigins, true);

    if (url.searchParams.has('error')) {
      return new Response(null, { status: 303, headers: { ...callbackHeaders, Location: integrationOutcomeLocation(returnOrigin, 'cancelled') } });
    }
    const code = url.searchParams.get('code');
    if (!code) throw new PublicError('Instagram connection was cancelled.');

    const provider = new MetaInstagramOAuthService(metaConfiguration(config));
    const tokens = await provider.exchangeAuthorizationCode(code);
    const profile = await provider.profile(tokens.accessToken);
    const accountId = await service('oauth.complete', {
      state_hash: stateHash,
      provider_account_id: profile.accountId,
      username: profile.username,
      access_token: tokens.accessToken,
      expires_at: tokens.accessTokenExpiresAt,
    });
    const { error: metadataError } = await serverClient().from('cs_social_accounts').update({
      display_name: profile.displayName,
      granted_scopes: tokens.scopes,
      last_successful_sync_at: new Date().toISOString(),
    }).eq('id', String(accountId));
    // oauth.complete is authoritative: do not tell the user a stored connection failed
    // just because optional profile metadata could not be synchronized.
    if (metadataError) console.error('Instagram account profile metadata could not be synchronized.');

    return new Response(null, { status: 303, headers: { ...callbackHeaders, Location: integrationOutcomeLocation(returnOrigin, 'connected') } });
  } catch {
    if (returnOrigin) {
      return new Response(null, { status: 303, headers: { ...callbackHeaders, Location: integrationOutcomeLocation(returnOrigin, 'failed') } });
    }
    return new Response('Instagram connection could not be completed. Return to COS -> Content & Social -> Social Publisher and try connecting again.', {
      status: 400,
      headers: { ...callbackHeaders, 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
});
