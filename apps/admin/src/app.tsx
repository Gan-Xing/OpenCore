import { LinkOutlined } from '@ant-design/icons';
import type { Settings as LayoutSettings } from '@ant-design/pro-components';
import { SettingDrawer } from '@ant-design/pro-components';
import type { RequestConfig, RunTimeLayoutConfig } from '@umijs/max';
import { getIntl, Helmet, history, Link } from '@umijs/max';
import { ConfigProvider } from 'antd';
import dayjs from 'dayjs';
import duration from 'dayjs/plugin/duration';
import relativeTime from 'dayjs/plugin/relativeTime';
import React from 'react';
import {
  AvatarDropdown,
  DocLink,
  ErrorBoundary,
  Footer,
  LangDropdown,
  NoticeBell,
  OfflineBanner,
  TenantSwitcher,
  StudioMenu,
  VersionDropdown,
} from '@/components';
import { DemoBanner } from '@/components/DemoBanner';
import {
  registrySummary,
  shellMenuItems,
  type ShellMenuItem,
} from '@/core/shellRegistry';
import {
  queryCurrentOpenCoreUser,
  toAdminCurrentUser,
  type AdminCurrentUser,
} from '@/services/opencore/auth';
import { postLoginPath } from '@/core/postLoginPath';
import { getAdminToken } from '@/services/opencore/token';
import { getOpenCoreAdminRuntimeConfig } from '@/services/opencore/runtimeConfig';
import type { SystemConfigRuntimeSummary } from '@opencore/sdk';
import useShadcnTheme from '@/theme/shadcnTheme';
import defaultSettings from '../config/defaultSettings';
import { errorConfig } from './requestErrorConfig';

dayjs.extend(duration);
dayjs.extend(relativeTime);

const isDev = process.env.NODE_ENV === 'development';
const loginPath = '/user/login';
const socialLoginPath = '/user/social-login';
const errorPaths = new Set(['/403', '/404', '/500']);
const publicPaths = new Set([loginPath, socialLoginPath, ...errorPaths]);
const fallbackAdminTitle = defaultSettings.title ?? 'OpenCore Admin';

function isPublicPath(pathname: string): boolean {
  return (
    publicPaths.has(pathname) ||
    pathname === '/redirect' ||
    pathname.startsWith('/redirect/')
  );
}

export type AdminInitialState = {
  settings?: Partial<LayoutSettings> & { logo?: string };
  currentUser?: AdminCurrentUser;
  permissions: readonly string[];
  menus: readonly ShellMenuItem[];
  registrySummary: typeof registrySummary;
  runtimeConfig?: SystemConfigRuntimeSummary;
  loading?: boolean;
  fetchUserInfo?: () => Promise<AdminCurrentUser | undefined>;
  settingDrawerOpen?: boolean;
};

function redirectToLogin(): void {
  const { pathname, search, hash } = history.location;

  history.replace(
    `${loginPath}?redirect=${encodeURIComponent(pathname + search + hash)}`,
  );
}

function formatAdminLayoutMessage(message: {
  defaultMessage?: string;
  id: string;
}): string {
  return getIntl().formatMessage(message);
}

export async function getInitialState(): Promise<AdminInitialState> {
  const runtimeConfig = await getOpenCoreAdminRuntimeConfig().catch(
    () => undefined,
  );
  const fetchUserInfo = async () => {
    try {
      const session = await queryCurrentOpenCoreUser();
      return toAdminCurrentUser(session.user);
    } catch (_error) {
      const { pathname } = history.location;

      if (!isPublicPath(pathname)) {
        redirectToLogin();
      }
    }

    return undefined;
  };

  const { location } = history;
  const baseState = {
    fetchUserInfo,
    menus: shellMenuItems,
    permissions: [],
    registrySummary,
    runtimeConfig,
    settings: {
      ...(defaultSettings as Partial<LayoutSettings>),
      title: runtimeConfig?.adminTitle ?? fallbackAdminTitle,
      logo: runtimeConfig?.adminLogo ?? defaultSettings.logo,
    },
    settingDrawerOpen: false,
  };

  // A direct visit to an error URL still needs the existing session for client-side navigation home.
  if (
    !isPublicPath(location.pathname) ||
    (errorPaths.has(location.pathname) && getAdminToken())
  ) {
    const currentUser = await fetchUserInfo();

    return {
      ...baseState,
      currentUser,
      permissions: currentUser?.permissionCodes ?? [],
    };
  }

  return baseState;
}

export const layout: RunTimeLayoutConfig = ({
  initialState,
  setInitialState,
}) => {
  return {
    formatMessage: formatAdminLayoutMessage,
    menuItemRender: (item, dom) => {
      if (item.path) {
        return (
          <Link to={item.path} prefetch>
            {dom}
          </Link>
        );
      }
      return dom;
    },
    actionsRender: () => {
      const localeEnabled =
        (initialState?.settings as { locale?: boolean })?.locale !== false;
      return [
        initialState?.permissions.includes('core:dashboard:read') && (
          <DocLink key="doc" />
        ),
        initialState?.currentUser &&
          initialState.currentUser.accessMode !== 'platform-visit' &&
          initialState.permissions.includes('tool:studio:read') && (
            <StudioMenu
              key={JSON.stringify([
                'studio',
                initialState.currentUser.id,
                initialState.currentUser.activeTenant?.id,
                initialState.currentUser.activeMembership?.id,
              ])}
            />
          ),
        <NoticeBell key="notice" />,
        <TenantSwitcher key="tenant" />,
        <VersionDropdown key="version" />,
        localeEnabled && <LangDropdown key="lang" />,
      ].filter(Boolean);
    },
    avatarProps: {
      src: initialState?.currentUser?.avatar,
      title: (
        <span
          className="opencore-account-label"
          title={
            initialState?.currentUser?.name ??
            initialState?.currentUser?.username
          }
        >
          {initialState?.currentUser?.name ??
            initialState?.currentUser?.username}
        </span>
      ),
      render: (_, avatarChildren) => (
        <AvatarDropdown>{avatarChildren}</AvatarDropdown>
      ),
    },
    footerRender: () => <Footer productName={initialState?.settings?.title} />,
    onPageChange: () => {
      const { location } = history;

      if (initialState?.currentUser) {
        const target = postLoginPath(
          location.pathname,
          initialState.permissions,
          initialState.currentUser.accessMode,
        );
        if (target !== location.pathname) history.replace(target);
      } else if (!isPublicPath(location.pathname)) {
        history.replace(
          `${loginPath}?redirect=${encodeURIComponent(location.pathname + location.search + location.hash)}`,
        );
      }
    },
    links: isDev
      ? [
          <Link key="openapi" to="/tools/openapi" target="_blank">
            <LinkOutlined />
            <span>OpenAPI</span>
          </Link>,
        ]
      : [],
    ErrorBoundary,
    menuHeaderRender: undefined,
    childrenRender: (children) => {
      return (
        <>
          <Helmet>
            <link
              rel="icon"
              href={initialState?.settings?.logo ?? defaultSettings.logo}
            />
          </Helmet>
          {initialState?.currentUser && (
            <DemoBanner permissions={initialState.permissions} />
          )}
          {children}
          {isDev ? (
            <SettingDrawer
              disableUrlParams
              enableDarkTheme
              collapse={initialState?.settingDrawerOpen}
              onCollapseChange={(open) => {
                setInitialState((s) => ({
                  ...(s ?? {}),
                  menus: s?.menus ?? shellMenuItems,
                  permissions: s?.permissions ?? [],
                  registrySummary: s?.registrySummary ?? registrySummary,
                  settingDrawerOpen: open,
                }));
              }}
              settings={initialState?.settings}
              onSettingChange={(settings) => {
                setInitialState((s) => ({
                  ...(s ?? {}),
                  menus: s?.menus ?? shellMenuItems,
                  permissions: s?.permissions ?? [],
                  registrySummary: s?.registrySummary ?? registrySummary,
                  settings,
                }));
              }}
            />
          ) : null}
        </>
      );
    },
    ...initialState?.settings,
  };
};

export const request: RequestConfig = {
  baseURL: process.env.ADMIN_API_BASE_URL ?? '',
  ...errorConfig,
};

const AppThemeProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const configProps = useShadcnTheme();

  return <ConfigProvider {...configProps}>{children}</ConfigProvider>;
};

export function rootContainer(container: React.ReactNode) {
  return (
    <AppThemeProvider>
      <OfflineBanner />
      <ErrorBoundary>{container}</ErrorBoundary>
    </AppThemeProvider>
  );
}
