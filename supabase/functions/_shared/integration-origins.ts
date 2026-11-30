const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const MAX_ALLOWED_ORIGINS = 20;

export type IntegrationOutcome = 'connected' | 'cancelled' | 'failed';

export function isOAuthState(value: string | null): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}

export function normalizeApplicationOrigin(value: string): string {
  const candidate = value.trim();
  if (!candidate) throw new Error('Application origin is empty.');

  const url = new URL(candidate);
  const loopbackHttp = url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname);
  if (url.protocol !== 'https:' && !loopbackHttp) {
    throw new Error('Application origins must use HTTPS outside loopback development.');
  }
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash || url.hostname.includes('*')) {
    throw new Error('Application origins must be exact origins without credentials, paths, queries, fragments, or wildcards.');
  }
  return url.origin;
}

export function parseApplicationOrigins(value: string): string[] {
  const origins = [...new Set(value.split(',').map(part => part.trim()).filter(Boolean).map(normalizeApplicationOrigin))];
  if (!origins.length) throw new Error('At least one application origin is required.');
  if (origins.length > MAX_ALLOWED_ORIGINS) throw new Error(`No more than ${MAX_ALLOWED_ORIGINS} application origins are allowed.`);
  return origins;
}

export function resolveApplicationOrigin(origin: string | null, allowedOrigins: readonly string[], required = false): string {
  if (!origin) {
    if (required) throw new Error('An application origin is required.');
    return allowedOrigins[0];
  }
  const normalized = normalizeApplicationOrigin(origin);
  if (!allowedOrigins.includes(normalized)) throw new Error('Origin is not allowed.');
  return normalized;
}

export function validateMetaRedirectUri(value: string): string {
  const url = new URL(value.trim());
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
      url.pathname !== '/functions/v1/social-publisher-callback') {
    throw new Error('The Meta redirect URI must be the exact HTTPS social-publisher callback URL.');
  }
  return url.href;
}

export function integrationOutcomeLocation(origin: string, outcome: IntegrationOutcome): string {
  const url = new URL('/app/sales-marketing', normalizeApplicationOrigin(origin));
  url.searchParams.set('integration', 'instagram');
  url.searchParams.set('connection', outcome);
  return url.href;
}
