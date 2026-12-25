import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  history: {
    location: {
      pathname: '/dashboard',
      search: '',
      hash: '',
    },
    replace: vi.fn(),
  },
  getOpenCoreAdminRuntimeConfig: vi.fn(),
  queryCurrentOpenCoreUser: vi.fn(),
}));

vi.mock('@umijs/max', () => ({
  getIntl: () => ({
    formatMessage: ({
      defaultMessage,
      id,
    }: {
      defaultMessage?: string;
      id: string;
    }) =>
      ({
        'menu.system.users': '用户管理',
      })[id] ??
      defaultMessage ??
      id,
  }),
  history: mocks.history,
  Link: ({ children }: any) => children,
}));

vi.mock('@/services/opencore/auth', () => ({
  queryCurrentOpenCoreUser: mocks.queryCurrentOpenCoreUser,
  toAdminCurrentUser: (user: any) => ({
    ...user,
    name: user.displayName,
    userid: user.id,
  }),
}));

vi.mock('@/services/opencore/runtimeConfig', () => ({
  getOpenCoreAdminRuntimeConfig: mocks.getOpenCoreAdminRuntimeConfig,
}));

vi.mock('@/core/shellRegistry', () => ({
  registrySummary: {
    shellModuleCount: 1,
    shellPermissionCount: 1,
    plannedModuleCount: 0,
  },
  shellMenuItems: [
    {
      key: 'dashboard.home',
      name: 'Dashboard',
      path: '/dashboard',
      permissionCode: 'core:dashboard:read',
      stage: 'S5',
      order: 10,
    },
  ],
}));

vi.mock('@/components', () => ({
  AvatarDropdown: () => null,
  DocLink: () => null,
  ErrorBoundary: ({ children }: any) => children,
  Footer: () => null,
  LangDropdown: () => null,
  StudioMenu: () => null,
  NoticeBell: () => null,
  OfflineBanner: () => null,
  TenantSwitcher: () => null,
  VersionDropdown: () => null,
}));

vi.mock('@ant-design/pro-components', () => ({
  SettingDrawer: () => null,
}));

vi.mock('@ant-design/icons', () => ({
  LinkOutlined: () => null,
}));

vi.mock('@/theme/shadcnTheme', () => ({
  default: () => ({}),
}));

vi.mock('./requestErrorConfig', () => ({
  errorConfig: {},
}));

vi.mock('../config/defaultSettings', () => ({
  default: { navTheme: 'light', logo: '/logo.svg' },
}));

describe('app getInitialState', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.history.location = {
      pathname: '/dashboard',
      search: '',
      hash: '',
    };
    mocks.getOpenCoreAdminRuntimeConfig.mockResolvedValue({
      adminTitle: 'OpenCore Admin',
      featureFlags: {
        'notice.inbox': true,
      },
      featureFlagRules: {
        'notice.inbox': {
          audienceRules: { mode: 'all', rules: [] },
          enabled: true,
          rolloutPercentage: 100,
        },
      },
      loginLockoutMinutes: 15,
      loginMaxFailedAttempts: 5,
    });
  });

  it('fetches the OpenCore current user when not on a public page', async () => {
    const { getInitialState } = await import('./app');
    mocks.queryCurrentOpenCoreUser.mockResolvedValue({
      user: {
        id: 'user_admin',
        username: 'admin',
        displayName: 'OpenCore Admin',
        roleCodes: ['admin'],
        postCodes: [],
        permissionCodes: ['core:dashboard:read'],
      },
    });

    const state = await getInitialState();

    expect(mocks.queryCurrentOpenCoreUser).toHaveBeenCalled();
    expect(mocks.getOpenCoreAdminRuntimeConfig).toHaveBeenCalled();
    expect(state.currentUser).toMatchObject({
      id: 'user_admin',
      name: 'OpenCore Admin',
      userid: 'user_admin',
    });
    expect(state.permissions).toEqual(['core:dashboard:read']);
    expect(state.settingDrawerOpen).toBe(false);
    expect(state.runtimeConfig?.loginLockoutMinutes).toBe(15);
    expect(state.runtimeConfig?.loginMaxFailedAttempts).toBe(5);
    expect(state.runtimeConfig?.featureFlags['notice.inbox']).toBe(true);
    expect(state.fetchUserInfo).toBeDefined();
  });

  it('redirects to login when current user fetch fails', async () => {
    const { getInitialState } = await import('./app');
    mocks.queryCurrentOpenCoreUser.mockRejectedValue(new Error('401'));

    const state = await getInitialState();

    expect(mocks.history.replace).toHaveBeenCalledWith(
      expect.stringContaining('/user/login?redirect='),
    );
    expect(state.currentUser).toBeUndefined();
    expect(state.permissions).toEqual([]);
  });

  it.each(['/403', '/404', '/500'])(
    'retains a signed-in user on %s so returning home works',
    async (pathname) => {
      const { getInitialState, layout } = await import('./app');
      const { setAdminToken, removeAdminToken } =
        await import('./services/opencore/token');
      mocks.history.location.pathname = pathname;
      mocks.queryCurrentOpenCoreUser.mockResolvedValue({
        user: {
          id: 'account-id',
          username: 'staff',
          permissionCodes: ['core:dashboard:read'],
        },
      });
      setAdminToken('active-test-session', false);
      try {
        const state = await getInitialState();
        expect(state.currentUser?.username).toBe('staff');
        const shell = layout({
          initialState: state,
          setInitialState: vi.fn(),
        } as any);
        mocks.history.location.pathname = '/dashboard';
        shell.onPageChange?.();
        expect(mocks.history.replace).not.toHaveBeenCalled();
      } finally {
        removeAdminToken();
      }
    },
  );

  it('leaves public error pages accessible without a login', async () => {
    const { getInitialState } = await import('./app');
    mocks.history.location.pathname = '/404';
    await getInitialState();
    expect(mocks.queryCurrentOpenCoreUser).not.toHaveBeenCalled();
    expect(mocks.history.replace).not.toHaveBeenCalled();
  });

  it('does not fetch current user on the login page', async () => {
    const { getInitialState } = await import('./app');
    mocks.history.location = {
      pathname: '/user/login',
      search: '',
      hash: '',
    };

    const state = await getInitialState();

    expect(mocks.queryCurrentOpenCoreUser).not.toHaveBeenCalled();
    expect(mocks.getOpenCoreAdminRuntimeConfig).toHaveBeenCalled();
    expect(state.currentUser).toBeUndefined();
    expect(state.fetchUserInfo).toBeDefined();
  });

  it('does not fetch current user on redirect utility pages', async () => {
    const { getInitialState } = await import('./app');
    mocks.history.location = {
      pathname: '/redirect/dashboard',
      search: '?tab=overview',
      hash: '#top',
    };

    const state = await getInitialState();

    expect(mocks.queryCurrentOpenCoreUser).not.toHaveBeenCalled();
    expect(mocks.history.replace).not.toHaveBeenCalled();
    expect(state.currentUser).toBeUndefined();
    expect(state.fetchUserInfo).toBeDefined();
  });

  it('encodes redirect path correctly on auth failure', async () => {
    const { getInitialState } = await import('./app');
    mocks.history.location = {
      pathname: '/system/users',
      search: '?page=2',
      hash: '#section',
    };
    mocks.queryCurrentOpenCoreUser.mockRejectedValue(new Error('401'));

    await getInitialState();

    expect(mocks.history.replace).toHaveBeenCalledWith(
      `/user/login?redirect=${encodeURIComponent('/system/users?page=2#section')}`,
    );
  });

  it('includes default settings and shell metadata in initial state', async () => {
    const { getInitialState } = await import('./app');
    mocks.queryCurrentOpenCoreUser.mockResolvedValue({
      user: {
        id: 'user_admin',
        username: 'admin',
        displayName: 'OpenCore Admin',
        roleCodes: ['admin'],
        postCodes: [],
        permissionCodes: ['core:dashboard:read'],
      },
    });

    const state = await getInitialState();

    expect(state.settings).toEqual({
      navTheme: 'light',
      logo: '/logo.svg',
      title: 'OpenCore Admin',
    });
    expect(state.registrySummary.shellModuleCount).toBe(1);
    expect(state.menus).toHaveLength(1);
  });

  it('uses the same public title and logo on the login screen and the admin layout', async () => {
    const { getInitialState, layout } = await import('./app');
    mocks.getOpenCoreAdminRuntimeConfig.mockResolvedValue({
      adminTitle: 'OpenCore Runtime Admin',
      adminLogo: 'data:image/png;base64,iVBORw0KGgo=',
      featureFlags: {
        'notice.inbox': false,
      },
      featureFlagRules: {
        'notice.inbox': {
          audienceRules: { mode: 'all', rules: [] },
          enabled: false,
          rolloutPercentage: 25,
        },
      },
      loginLockoutMinutes: 20,
      loginMaxFailedAttempts: 4,
    });
    mocks.queryCurrentOpenCoreUser.mockResolvedValue({
      user: {
        id: 'user_admin',
        username: 'admin',
        displayName: 'OpenCore Admin',
        roleCodes: ['admin'],
        postCodes: [],
        permissionCodes: ['core:dashboard:read'],
      },
    });

    const state = await getInitialState();

    const shell = layout({
      initialState: state,
      setInitialState: vi.fn(),
    } as any);
    expect(shell.bgLayoutImgList ?? []).toHaveLength(0);
    expect(shell.logo).toBe('data:image/png;base64,iVBORw0KGgo=');
    mocks.history.location.pathname = '/user/login';
    const loginState = await getInitialState();
    expect(loginState.settings).toEqual(state.settings);
    mocks.history.location.pathname = '/user/social-login';
    expect((await getInitialState()).settings).toEqual(state.settings);
    expect(state.settings?.title).toBe('OpenCore Runtime Admin');
    expect(state.runtimeConfig?.loginLockoutMinutes).toBe(20);
    expect(state.runtimeConfig?.loginMaxFailedAttempts).toBe(4);
    expect(state.runtimeConfig?.featureFlags['notice.inbox']).toBe(false);
  });

  it('uses Umi locale messages for ProLayout menu labels', async () => {
    const { layout } = await import('./app');

    const layoutConfig = layout({
      initialState: undefined,
      setInitialState: vi.fn(),
    } as any);

    expect(
      layoutConfig.formatMessage?.({
        id: 'menu.system.users',
        defaultMessage: 'system.users',
      }),
    ).toBe('用户管理');
  });
});
