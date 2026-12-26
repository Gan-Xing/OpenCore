import { postLoginPath } from '@/core/postLoginPath';
import {
  AlipayCircleOutlined,
  GithubOutlined,
  GoogleOutlined,
  LinkOutlined,
  LockOutlined,
  TikTokOutlined,
  UserOutlined,
  WechatOutlined,
  WindowsOutlined,
} from '@ant-design/icons';
import {
  LoginForm,
  ProFormCheckbox,
  ProFormText,
} from '@ant-design/pro-components';
import {
  FormattedMessage,
  Helmet,
  SelectLang,
  useIntl,
  useModel,
} from '@umijs/max';
import {
  Alert,
  App,
  Button,
  Divider,
  Modal,
  Space,
  Tooltip,
  Typography,
} from 'antd';
import { createStyles } from 'antd-style';
import React, { startTransition, useEffect, useState } from 'react';
import { Footer } from '@/components';
import { DemoBanner } from '@/components/DemoBanner';
import { registrySummary, shellMenuItems } from '@/core/shellRegistry';
import { formatRequestErrorMessage } from '@/requestErrorConfig';
import {
  listOpenCoreSocialAuthProviders,
  loginToOpenCore,
  selectOpenCoreLoginTenant,
  startOpenCoreSocialAuthFlow,
  toAdminCurrentUser,
} from '@/services/opencore/auth';
import type {
  LoginResponse,
  SocialAuthProviderSummary,
  TenantSelectionLoginResponse,
} from '@opencore/sdk';
import { PasswordRecoveryModal } from './PasswordRecoveryModal';
import Settings from '../../../../config/defaultSettings';

type LoginValues = {
  autoLogin?: boolean;
  password: string;
  tenantCode?: string;
  username: string;
};

const useStyles = createStyles(({ token }) => {
  return {
    lang: {
      width: 42,
      height: 42,
      lineHeight: '42px',
      position: 'fixed',
      right: 16,
      borderRadius: token.borderRadius,
      ':hover': {
        backgroundColor: token.colorBgTextHover,
      },
    },
    container: {
      display: 'flex',
      flexDirection: 'column',
      minHeight: '100dvh',
      overflow: 'auto',
      background: `linear-gradient(135deg, ${token.colorPrimaryBg}, ${token.colorBgContainer} 55%, ${token.colorBgLayout})`,
    },
    loginPolicyText: {
      fontSize: 12,
      lineHeight: '20px',
    },
    socialButton: {
      justifyContent: 'flex-start',
      minHeight: 40,
      transition: 'transform 160ms ease, border-color 160ms ease',
      ':active': {
        transform: 'translateY(1px) scale(0.99)',
      },
    },
    socialGrid: {
      display: 'grid',
      gap: 8,
      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    },
    socialMessage: {
      display: 'block',
      fontSize: 12,
      lineHeight: '18px',
      marginTop: 8,
    },
  };
});

const SOCIAL_REDIRECT_STORAGE_PREFIX = 'opencore.social.redirect.';

const Lang = () => {
  const { styles } = useStyles();

  return (
    <div className={styles.lang} data-lang>
      {SelectLang && <SelectLang />}
    </div>
  );
};

const LoginMessage: React.FC<{
  content: string;
}> = ({ content }) => {
  return (
    <Alert
      style={{
        marginBottom: 24,
      }}
      title={content}
      type="error"
      showIcon
    />
  );
};

function getSafeRedirectUrl(redirect: string | null): string {
  if (!redirect?.startsWith('/')) return '/dashboard';

  if (redirect.startsWith('//')) return '/dashboard';

  try {
    const parsed = new URL(redirect, window.location.origin);

    if (parsed.origin !== window.location.origin) return '/dashboard';

    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return '/dashboard';
  }
}

const Login: React.FC = () => {
  const [loginError, setLoginError] = useState<string>();
  const [tenantChoice, setTenantChoice] = useState<
    TenantSelectionLoginResponse & { remember: boolean }
  >();
  const [selectingMembership, setSelectingMembership] = useState<string>();
  const [recovering, setRecovering] = useState(false);
  const [socialProviders, setSocialProviders] = useState<
    readonly SocialAuthProviderSummary[]
  >([]);
  const [socialLoading, setSocialLoading] = useState(false);
  const [startingProviderCode, setStartingProviderCode] = useState<string>();
  const { initialState, setInitialState } = useModel('@@initialState');
  const { styles } = useStyles();
  const { message } = App.useApp();
  const intl = useIntl();
  const runtimeTitle =
    initialState?.settings?.title ?? Settings.title ?? 'OpenCore Admin';
  const loginLockoutMinutes = initialState?.runtimeConfig?.loginLockoutMinutes;
  const loginMaxFailedAttempts =
    initialState?.runtimeConfig?.loginMaxFailedAttempts;

  useEffect(() => {
    let mounted = true;

    listOpenCoreSocialAuthProviders()
      .then((providers) => {
        if (mounted) {
          setSocialProviders(providers);
        }
      })
      .catch(() => {
        if (mounted) {
          setSocialProviders([]);
        }
      });

    return () => {
      mounted = false;
    };
  }, []);

  const finishLogin = async (session: LoginResponse) => {
    const currentUser =
      (await initialState?.fetchUserInfo?.()) ??
      toAdminCurrentUser(session.user);

    startTransition(() => {
      setInitialState((s) => ({
        ...(s ?? {}),
        currentUser,
        menus: s?.menus ?? shellMenuItems,
        permissions: currentUser.permissionCodes,
        registrySummary: s?.registrySummary ?? registrySummary,
      }));
    });

    message.success(
      intl.formatMessage({
        id: 'pages.login.success',
        defaultMessage: 'Login successful.',
      }),
    );

    const urlParams = new URL(window.location.href).searchParams;
    window.location.href = postLoginPath(
      getSafeRedirectUrl(urlParams.get('redirect')),
      currentUser.permissionCodes,
      currentUser.accessMode,
    );
  };

  const showLoginError = (error: unknown) => {
    const defaultLoginFailureMessage = intl.formatMessage({
      id: 'pages.login.failure',
      defaultMessage: 'Login failed. Please try again.',
    });
    const errorMessage =
      formatRequestErrorMessage(error) || defaultLoginFailureMessage;

    setLoginError(errorMessage);
    message.error(errorMessage);
  };

  const handleSubmit = async (values: LoginValues) => {
    setLoginError(undefined);
    try {
      const remember = values.autoLogin ?? true;
      const session = await loginToOpenCore(
        {
          username: values.username,
          password: values.password,
          tenantCode: values.tenantCode?.trim() || undefined,
        },
        remember,
      );
      if (session.status === 'tenant_selection_required') {
        setTenantChoice({ ...session, remember });
        return;
      }
      await finishLogin(session);
    } catch (error) {
      showLoginError(error);
    }
  };

  const selectMembership = async (membershipId: string) => {
    if (!tenantChoice || selectingMembership) return;
    setSelectingMembership(membershipId);
    try {
      const session = await selectOpenCoreLoginTenant(
        {
          loginTicket: tenantChoice.loginTicket,
          membershipId,
        },
        tenantChoice.remember,
      );
      await finishLogin(session);
    } catch (error) {
      showLoginError(error);
    } finally {
      setSelectingMembership(undefined);
      setTenantChoice(undefined);
    }
  };

  const handleSocialLogin = async (provider: SocialAuthProviderSummary) => {
    if (provider.status !== 'ready') {
      message.warning(provider.message);
      return;
    }

    setSocialLoading(true);
    setStartingProviderCode(provider.code);
    try {
      const urlParams = new URL(window.location.href).searchParams;
      const redirect = getSafeRedirectUrl(urlParams.get('redirect'));
      const flow = await startOpenCoreSocialAuthFlow({
        providerCode: provider.code,
        redirect,
      });

      window.sessionStorage.setItem(
        `${SOCIAL_REDIRECT_STORAGE_PREFIX}${flow.state}`,
        redirect,
      );
      window.location.href = flow.authorizationUrl;
    } catch (error) {
      const errorMessage =
        formatRequestErrorMessage(error) ||
        intl.formatMessage({
          id: 'pages.login.social.startFailure',
          defaultMessage: 'Unable to start social login.',
        });
      message.error(errorMessage);
    } finally {
      setSocialLoading(false);
      setStartingProviderCode(undefined);
    }
  };

  return (
    <div className={styles.container}>
      <Helmet>
        <link rel="icon" href={initialState?.settings?.logo ?? Settings.logo} />
        <title>
          {intl.formatMessage({
            id: 'menu.login',
            defaultMessage: 'Login',
          })}
          {runtimeTitle && ` - ${runtimeTitle}`}
        </title>
      </Helmet>
      <Lang />
      <div
        style={{
          flex: '1',
          padding: '32px 0',
        }}
      >
        <LoginForm<LoginValues>
          contentStyle={{
            minWidth: 280,
            maxWidth: '75vw',
          }}
          logo={
            <img
              alt="logo"
              src={initialState?.settings?.logo ?? Settings.logo}
            />
          }
          title={runtimeTitle}
          subTitle={
            <Space direction="vertical" size={2}>
              <span>
                {intl.formatMessage({
                  id: 'pages.layouts.userLayout.title',
                  defaultMessage: 'Enterprise administration console',
                })}
              </span>
              {typeof loginLockoutMinutes === 'number' &&
              typeof loginMaxFailedAttempts === 'number' ? (
                <Typography.Text
                  className={styles.loginPolicyText}
                  type="secondary"
                >
                  {intl.formatMessage(
                    {
                      id: 'pages.login.lockoutPolicy',
                      defaultMessage:
                        'Login lockout policy: {attempts} failed attempts / {minutes} minutes',
                    },
                    {
                      attempts: loginMaxFailedAttempts,
                      minutes: loginLockoutMinutes,
                    },
                  )}
                </Typography.Text>
              ) : null}
            </Space>
          }
          initialValues={{
            autoLogin: true,
          }}
          onFinish={async (values) => {
            await handleSubmit(values);
          }}
        >
          <DemoBanner />
          {loginError && <LoginMessage content={loginError} />}
          <ProFormText
            name="username"
            fieldProps={{
              size: 'large',
              prefix: <UserOutlined />,
            }}
            placeholder={intl.formatMessage({
              id: 'pages.login.username.placeholder',
              defaultMessage: 'Username',
            })}
            rules={[
              {
                required: true,
                message: (
                  <FormattedMessage
                    id="pages.login.username.required"
                    defaultMessage="Please input your username."
                  />
                ),
              },
            ]}
          />
          <ProFormText
            name="tenantCode"
            fieldProps={{
              size: 'large',
              prefix: <LinkOutlined />,
            }}
            placeholder={intl.formatMessage({
              id: 'pages.login.tenantCode.placeholder',
              defaultMessage: 'Tenant code',
            })}
          />
          <ProFormText.Password
            name="password"
            fieldProps={{
              size: 'large',
              prefix: <LockOutlined />,
            }}
            placeholder={intl.formatMessage({
              id: 'pages.login.password.placeholder',
              defaultMessage: 'Password',
            })}
            rules={[
              {
                required: true,
                message: (
                  <FormattedMessage
                    id="pages.login.password.required"
                    defaultMessage="Please input your password."
                  />
                ),
              },
            ]}
          />
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 24,
            }}
          >
            <ProFormCheckbox noStyle name="autoLogin">
              <FormattedMessage
                id="pages.login.rememberMe"
                defaultMessage="Remember me"
              />
            </ProFormCheckbox>
            <Button type="link" onClick={() => setRecovering(true)}>
              <FormattedMessage
                id="pages.login.recovery.forgot"
                defaultMessage="Forgot password?"
              />
            </Button>
          </div>
          <Divider plain>
            {intl.formatMessage({
              id: 'pages.login.social.divider',
              defaultMessage: 'Other sign-in methods',
            })}
          </Divider>
          <div className={styles.socialGrid}>
            {socialProviders.map((provider) => {
              const ready = provider.status === 'ready';
              const loading = startingProviderCode === provider.code;
              const button = (
                <Button
                  key={provider.code}
                  block
                  className={styles.socialButton}
                  disabled={!ready || socialLoading}
                  icon={renderSocialIcon(provider.icon)}
                  loading={loading}
                  onClick={() => void handleSocialLogin(provider)}
                >
                  {provider.name}
                </Button>
              );

              return ready ? (
                <span key={provider.code}>{button}</span>
              ) : (
                <Tooltip key={provider.code} title={provider.message}>
                  <span>{button}</span>
                </Tooltip>
              );
            })}
          </div>
          <Typography.Text className={styles.socialMessage} type="secondary">
            {intl.formatMessage({
              id: 'pages.login.social.hint',
              defaultMessage:
                'Unavailable channels require third-party app configuration before use.',
            })}
          </Typography.Text>
        </LoginForm>
        <Modal
          title={intl.formatMessage({
            id: 'pages.login.tenantSelectionRequired',
            defaultMessage: 'Choose a company',
          })}
          open={Boolean(tenantChoice)}
          onCancel={() => !selectingMembership && setTenantChoice(undefined)}
          footer={null}
        >
          <Space orientation="vertical" style={{ width: '100%' }}>
            {tenantChoice?.tenantOptions.map((option) => (
              <Button
                key={option.membershipId}
                block
                size="large"
                style={{
                  minHeight: 40,
                  height: 'auto',
                  paddingBlock: 8,
                  whiteSpace: 'normal',
                  overflowWrap: 'anywhere',
                }}
                disabled={Boolean(selectingMembership)}
                loading={selectingMembership === option.membershipId}
                onClick={() => void selectMembership(option.membershipId)}
              >
                <span style={{ minWidth: 0 }}>
                  {option.name} ({option.code})
                </span>
              </Button>
            ))}
          </Space>
        </Modal>
        {recovering && (
          <PasswordRecoveryModal onClose={() => setRecovering(false)} />
        )}
      </div>
      <Footer productName={runtimeTitle} />
    </div>
  );
};

function renderSocialIcon(icon: string) {
  switch (icon) {
    case 'alipay-circle':
      return <AlipayCircleOutlined />;
    case 'github':
      return <GithubOutlined />;
    case 'google':
      return <GoogleOutlined />;
    case 'tik-tok':
      return <TikTokOutlined />;
    case 'wechat':
      return <WechatOutlined />;
    case 'windows':
      return <WindowsOutlined />;
    default:
      return <LinkOutlined />;
  }
}

export default Login;
