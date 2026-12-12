import type { OAuthProviderCallbackDto } from './integration.dto';

export const supportedOAuthProviders = new Set([
  'oauth.github',
  'oauth.google',
  'oauth.microsoft',
]);

function isolatedCallbacks(env: NodeJS.ProcessEnv) {
  return (
    env.NODE_ENV === 'test' &&
    env.API_HOST === '127.0.0.1' &&
    env.OPENCORE_PHASE1_DISPOSABLE === 'true' &&
    env.OPENCORE_OAUTH_TEST_CALLBACKS === 'true'
  );
}

// Only an explicit rejection or a local fixture may skip the provider exchange.
// Never pass the original query into an error path with an identity attached.
export function resolveCallbackBeforeExchange(
  providerCode: string,
  query: OAuthProviderCallbackDto,
): OAuthProviderCallbackDto | undefined {
  const state = query.state;
  if (typeof query.error === 'string' && query.error.trim()) {
    return { state, error: query.error.trim() };
  }
  if (!supportedOAuthProviders.has(providerCode)) {
    return { state, error: 'oauth_exchange_unsupported_provider' };
  }
  if (typeof query.code !== 'string' || !query.code.trim()) {
    return { state, error: 'oauth_exchange_missing_code' };
  }
  if (isolatedCallbacks(process.env)) {
    if (
      providerCode === 'oauth.github' &&
      typeof query.providerAccountId === 'string' &&
      query.providerAccountId.trim()
    ) {
      return {
        state,
        code: query.code,
        providerAccountId: query.providerAccountId.trim(),
        scopes: query.scopes,
        expiresInSeconds: query.expiresInSeconds,
      };
    }
    // Synthetic callbacks never send even a malformed test code to a real provider.
    return { state, error: 'oauth_exchange_missing_test_identity' };
  }
  if (query.providerAccountId !== undefined) {
    return { state, error: 'oauth_exchange_unverified_identity' };
  }
  return undefined;
}
