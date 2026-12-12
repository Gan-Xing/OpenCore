import { SocialAuthService } from '../../core/rbac/social-auth.service';
import { IntegrationController } from './integration.controller';
import { SeedIntegrationRepository } from './seed-integration.repository';

const isolated = {
  NODE_ENV: 'test',
  API_HOST: '127.0.0.1',
  OPENCORE_PHASE1_DISPOSABLE: 'true',
  OPENCORE_OAUTH_TEST_CALLBACKS: 'true',
};

describe('OAuth identity source', () => {
  beforeEach(() => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('Offline test'));
  });

  afterEach(() => jest.restoreAllMocks());

  it.each([
    { NODE_ENV: 'production' },
    { NODE_ENV: 'development' },
    { OPENCORE_PHASE1_DISPOSABLE: 'false' },
    { OPENCORE_OAUTH_TEST_CALLBACKS: '' },
    { API_HOST: '0.0.0.0' },
    { API_HOST: '' },
  ])('rejects direct identities on both routes with %j', async (override) => {
    jest.replaceProperty(process, 'env', {
      ...process.env,
      ...isolated,
      ...override,
    });
    await checkBothCallbacks('rejected');
  });

  it('uses offline fixtures only on an explicitly isolated loopback test API', async () => {
    jest.replaceProperty(process, 'env', { ...process.env, ...isolated });
    await checkBothCallbacks('accepted');
  });

  it('fails closed for unknown states and unsupported providers', async () => {
    jest.replaceProperty(process, 'env', {
      ...process.env,
      NODE_ENV: 'production',
    });
    const repository = new SeedIntegrationRepository();
    const controller = new IntegrationController(repository);
    const record = jest.spyOn(repository, 'callbackOAuthProvider');
    await controller.callbackOAuthProvider(
      'github',
      { response: 'json', state: 'missing', code: 'unused' },
      { redirect: jest.fn() },
    );
    expect(record).toHaveBeenLastCalledWith('github', {
      state: 'missing',
      error: 'oauth_exchange_invalid_state',
    });
    await controller.callbackOAuthProvider(
      'wechat',
      { response: 'json', state: 'unsupported', code: 'unused' },
      { redirect: jest.fn() },
    );
    expect(record).toHaveBeenLastCalledWith('wechat', {
      state: 'unsupported',
      error: 'oauth_exchange_unsupported_provider',
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('exposes no ready sign-in channels or secrets on an unconfigured installation', async () => {
    const repository = new SeedIntegrationRepository();
    await repository.disableProvider('oauth.github');
    const social = new SocialAuthService({} as never, repository, {} as never);
    const providers = await social.listProviders();
    expect(providers).toHaveLength(6);
    for (const provider of providers) {
      expect(provider).toMatchObject({
        status: 'requires_configuration',
        issue: 'disabled',
      });
      expect(Object.keys(provider).sort()).toEqual([
        'code',
        'icon',
        'issue',
        'message',
        'name',
        'status',
      ]);
      await expect(
        social.startFlow({ providerCode: provider.code }),
      ).rejects.toThrow();
    }
    expect(fetch).not.toHaveBeenCalled();
  });
});

async function checkBothCallbacks(expected: 'accepted' | 'rejected') {
  const repository = new SeedIntegrationRepository();
  const controller = new IntegrationController(repository);
  const social = new SocialAuthService({} as never, repository, {} as never);
  const start = () =>
    repository.startOAuthFlow({
      providerCode: 'oauth.github',
      subjectType: 'social-login',
      subjectId: 'test-user',
    });
  const input = {
    code: 'fixture-code',
    providerAccountId: 'github:synthetic-account',
  };
  const first = await start();
  const result = await controller.callbackOAuthProvider(
    'github',
    { ...input, response: 'json', state: first.state },
    { redirect: jest.fn() },
  );
  expect(result?.status).toBe(expected);
  const second = await start();
  const location = new URL(
    await social.handleCallback('github', { ...input, state: second.state }),
  );
  expect(location.searchParams.get('socialStatus')).toBe(expected);
  const completed = await repository.listOAuthFlows({ status: 'completed' });
  expect(completed.total).toBe(expected === 'accepted' ? 2 : 0);
  expect(fetch).not.toHaveBeenCalled();
}
