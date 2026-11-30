import { createClient } from 'npm:@supabase/supabase-js@2.110.0';
import { parseApplicationOrigins, resolveApplicationOrigin, validateMetaRedirectUri } from './integration-origins.ts';

export class PublicError extends Error { constructor(message: string, public status = 400) { super(message); } }

export function environment(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new PublicError('Publishing is not configured for this environment.', 503);
  return value;
}

export function environmentAny(...names: string[]): string {
  for (const name of names) {
    const value = Deno.env.get(name);
    if (value) return value;
  }
  throw new PublicError('Publishing is not configured for this environment.', 503);
}

export function configuration() {
  const url = environment('SUPABASE_URL');
  const expected = environment('COS_PUBLISHER_EXPECTED_PROJECT_REF');
  if (new URL(url).hostname !== `${expected}.supabase.co` || environment('COS_PUBLISHER_ENABLED') !== 'true') {
    throw new PublicError('Publishing is disabled for this environment.', 503);
  }
  try {
    const configuredOrigins = Deno.env.get('COS_PUBLISHER_APP_ORIGINS') ?? environment('COS_PUBLISHER_APP_ORIGIN');
    const redirectUri = Deno.env.get('META_REDIRECT_URI') ?? `${url}/functions/v1/social-publisher-callback`;
    return {
      url,
      appOrigins: parseApplicationOrigins(configuredOrigins),
      redirectUri: validateMetaRedirectUri(redirectUri),
      apiVersion: environmentAny('META_API_VERSION', 'INSTAGRAM_API_VERSION'),
    };
  } catch {
    throw new PublicError('Publishing is not configured for this environment.', 503);
  }
}

export function metaConfiguration(config = configuration()) {
  return {
    appId: environmentAny('META_APP_ID', 'INSTAGRAM_APP_ID'),
    appSecret: environmentAny('META_APP_SECRET', 'INSTAGRAM_APP_SECRET'),
    redirectUri: config.redirectUri,
    apiVersion: config.apiVersion,
  };
}

export function serverClient() {
  return createClient(environment('SUPABASE_URL'), environment('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function authenticatedClient(req: Request) {
  const authorization = req.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) throw new PublicError('Sign in to COS first.', 401);
  const client = createClient(environment('SUPABASE_URL'), environment('SUPABASE_ANON_KEY'), { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.auth.getUser(authorization.slice(7));
  if (error || !data.user) throw new PublicError('Your COS session is invalid or expired.', 401);
  return { client, user: data.user };
}

export async function service(action: string, payload: Record<string, unknown> = {}) {
  const { data, error } = await serverClient().rpc('cs_publisher_service', { p_action: action, p_payload: payload });
  // Do not serialize database/provider errors: a credential operation can contain secrets.
  if (error) throw new PublicError('The publishing operation was rejected. Check access, connection state, and job status.', 409);
  return data;
}

export function requestOrigin(req: Request, appOrigins: readonly string[], required = false): string {
  try {
    return resolveApplicationOrigin(req.headers.get('Origin'), appOrigins, required);
  } catch {
    throw new PublicError('Origin is not allowed.', 403);
  }
}

export function cors(req: Request, appOrigins: readonly string[]) {
  const origin = requestOrigin(req, appOrigins);
  return { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin' };
}

export function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), { status, headers: { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}
