import { BellOutlined, CheckOutlined, ReloadOutlined } from '@ant-design/icons';
import { history, useAccess, useIntl, useModel } from '@umijs/max';
import type { SystemNoticeInboxSummary } from '@opencore/sdk';
import type { MenuProps } from 'antd';
import { Alert, Badge, Button, Drawer, Empty, Pagination, Spin } from 'antd';
import { createStyles } from 'antd-style';
import React, { useEffect, useRef, useState } from 'react';
import {
  getOpenCoreSystemNoticeUnreadCount,
  listOpenCoreUnreadSystemNotices,
  markAllOpenCoreSystemNoticesRead,
  markOpenCoreSystemNoticesRead,
  pageOpenCoreSystemNoticeInbox,
} from '@/services/opencore/platform';
import HeaderDropdown from '../HeaderDropdown';

const useStyles = createStyles(({ token, css }) => ({
  action: css`
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    height: 36px !important;
    min-width: 36px;
    padding-inline: 8px !important;
    padding-block: 0 !important;
    border-radius: ${token.borderRadius}px !important;
  `,
  badge: css`
    display: inline-flex;
    line-height: 1;
  `,
  notice: css`
    padding-block: 16px;
    border-bottom: 1px solid ${token.colorBorderSecondary};
    overflow-wrap: anywhere;
    p {
      margin: 8px 0;
      white-space: pre-wrap;
    }
  `,
  noticeTitle: css`
    max-width: 260px;
    overflow: hidden;
    color: ${token.colorText};
    font-weight: 500;
    text-overflow: ellipsis;
    white-space: nowrap;
  `,
  noticeMeta: css`
    margin-top: 2px;
    color: ${token.colorTextSecondary};
    font-size: 12px;
  `,
}));

const inboxPageSize = 5;

export const NoticeBell: React.FC = () => {
  const { initialState } = useModel('@@initialState');
  const { canReadSystemNotices } = useAccess();
  const user = initialState?.currentUser;
  if (!user) return null;

  // Remount on a company change, even if the account stays the same.
  return (
    <ScopedNoticeBell
      key={JSON.stringify([
        user.id,
        user.activeTenant?.id,
        user.activeMembership?.id,
        canReadSystemNotices,
      ])}
      manager={Boolean(canReadSystemNotices)}
    />
  );
};

function ScopedNoticeBell({ manager }: { manager: boolean }) {
  const { styles } = useStyles();
  const intl = useIntl();
  const [page, setPage] = useState<number>();
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision((value) => value + 1);
  const [snapshot, setSnapshot] = useState<{
    unreadCount: number;
    items: readonly SystemNoticeInboxSummary[];
    total: number;
  }>();
  const [failure, setFailure] = useState<'load' | { readId?: string }>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setFailure(undefined);
    const load = async () => {
      try {
        const [count, notices] = await Promise.all([
          getOpenCoreSystemNoticeUnreadCount(),
          manager
            ? listOpenCoreUnreadSystemNotices(5).then((items) => ({
                items,
                total: items.length,
              }))
            : page
              ? pageOpenCoreSystemNoticeInbox({ page, pageSize: inboxPageSize })
              : undefined,
        ]);
        if (!current) return;
        if (page && notices && page > 1 && !notices.items.length) {
          setPage(Math.max(1, Math.ceil(notices.total / inboxPageSize)));
          return;
        }
        setSnapshot({
          unreadCount: count.unreadCount,
          items: notices?.items ?? [],
          total: notices?.total ?? 0,
        });
      } catch {
        if (current) setFailure('load');
      } finally {
        if (current) setLoading(false);
      }
    };
    void load();
    return () => {
      current = false;
    };
  }, [manager, page, revision]);

  const openInbox = () => history.push('/system/notices?tab=inbox');
  const formatMessage = (
    id: string,
    defaultMessage: string,
    values?: Record<string, number | string>,
  ) =>
    values
      ? intl.formatMessage({ id, defaultMessage }, values)
      : intl.formatMessage({ id, defaultMessage });
  const noticeTypeLabels = {
    announcement: formatMessage(
      'pages.system.notices.type.announcement',
      'announcement',
    ),
    maintenance: formatMessage(
      'pages.system.notices.type.maintenance',
      'maintenance',
    ),
    security: formatMessage('pages.system.notices.type.security', 'security'),
  };
  const formatNoticeTime = (value: string | undefined) =>
    value
      ? intl.formatDate(new Date(value), {
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          month: '2-digit',
          year: 'numeric',
        })
      : '';

  const markRead = async (id?: string) => {
    if (pending.current) return;
    pending.current = true;
    setSaving(true);
    try {
      if (id) await markOpenCoreSystemNoticesRead({ ids: [id] });
      else await markAllOpenCoreSystemNoticesRead();
      if (!mounted.current) return;
      refresh();
      if (manager) openInbox();
    } catch {
      if (mounted.current) setFailure({ readId: id });
    } finally {
      pending.current = false;
      if (mounted.current) setSaving(false);
    }
  };

  const label = formatMessage(
    'pages.system.notices.bell.tooltip',
    'System notice inbox',
  );
  const markAll = formatMessage(
    'pages.system.notices.bell.markAllRead',
    'Mark all read',
  );
  const retry = formatMessage('app.error.retry', 'Retry');
  const retryFailed = () => {
    if (failure && failure !== 'load') void markRead(failure.readId);
    else refresh();
  };
  const error =
    failure && failure !== 'load'
      ? formatMessage(
          'app.request.errorFallback',
          'The request failed. Please try again.',
        )
      : formatMessage(
          'pages.system.notices.inbox.loadFailure',
          'Unable to load live system notice inbox.',
        );
  const meta = (notice: SystemNoticeInboxSummary) => (
    <div className={styles.noticeMeta}>
      {formatMessage('pages.system.notices.bell.itemMeta', '{type} · {time}', {
        time: formatNoticeTime(notice.publishedAt ?? notice.createdAt),
        type: noticeTypeLabels[notice.type],
      })}
    </div>
  );
  const button = (
    <Button
      type="text"
      className={styles.action}
      aria-label={label}
      title={failure ? error : label}
      onClick={manager ? undefined : () => setPage(1)}
      icon={
        <Badge
          className={styles.badge}
          count={failure ? '!' : snapshot?.unreadCount}
          size="small"
          overflowCount={99}
          offset={[2, -1]}
        >
          <BellOutlined />
        </Badge>
      }
    />
  );
  const items = snapshot?.items ?? [];

  if (manager) {
    const menuItems: MenuProps['items'] = [];
    if (loading) {
      menuItems.push({
        key: 'loading',
        disabled: true,
        label: <Spin size="small" />,
      });
    } else {
      menuItems.push({
        key: 'open-inbox',
        label: formatMessage(
          'pages.system.notices.bell.openInbox',
          'Open inbox',
        ),
        onClick: openInbox,
      });
      if (failure) {
        menuItems.push(
          { key: 'error', disabled: true, label: error },
          {
            key: 'retry',
            label: retry,
            disabled: saving,
            onClick: retryFailed,
          },
        );
      } else if (items.length) {
        menuItems.push(
          {
            key: 'mark-all',
            icon: <CheckOutlined />,
            label: markAll,
            disabled: saving,
            onClick: () => void markRead(),
          },
          { type: 'divider' },
          ...items.map((notice) => ({
            key: notice.id,
            disabled: saving,
            label: (
              <div>
                <div className={styles.noticeTitle}>{notice.title}</div>
                {meta(notice)}
              </div>
            ),
            onClick: () => void markRead(notice.id),
          })),
        );
      } else {
        menuItems.push({
          key: 'empty',
          disabled: true,
          label: formatMessage(
            'pages.system.notices.bell.empty',
            'No unread system notices',
          ),
        });
      }
    }
    return (
      <HeaderDropdown
        placement="bottomRight"
        arrow
        trigger={['click']}
        menu={{ selectedKeys: [], items: menuItems, style: { minWidth: 280 } }}
      >
        {button}
      </HeaderDropdown>
    );
  }

  return (
    <>
      {button}
      <Drawer
        title={label}
        open={page !== undefined}
        size="min(440px, 100vw)"
        destroyOnHidden
        onClose={() => setPage(undefined)}
        extra={
          <Button
            type="text"
            icon={<ReloadOutlined />}
            aria-label={formatMessage(
              'pages.system.notices.actions.refresh',
              'Refresh',
            )}
            onClick={refresh}
            loading={loading}
            disabled={saving}
          />
        }
        footer={
          snapshot &&
          snapshot.total > inboxPageSize &&
          !failure && (
            <Pagination
              current={page}
              size="small"
              pageSize={inboxPageSize}
              showSizeChanger={false}
              showLessItems
              total={snapshot.total}
              disabled={loading || saving}
              onChange={setPage}
            />
          )
        }
      >
        {failure && (
          <Alert
            type="error"
            showIcon
            title={error}
            action={
              <Button size="small" disabled={saving} onClick={retryFailed}>
                {retry}
              </Button>
            }
          />
        )}
        {loading ? (
          <Spin />
        ) : (
          failure !== 'load' &&
          (items.length ? (
            <>
              <Button
                aria-label={markAll}
                disabled={!snapshot?.unreadCount || saving}
                icon={<CheckOutlined />}
                onClick={() => void markRead()}
              >
                {markAll}
              </Button>
              {items.map((notice) => (
                <article key={notice.id} className={styles.notice}>
                  <strong>{notice.title}</strong>
                  {meta(notice)}
                  <p>{notice.content}</p>
                  {notice.read ? (
                    <span className={styles.noticeMeta}>
                      {formatMessage(
                        'pages.system.notices.inbox.actions.alreadyRead',
                        'Already read',
                      )}
                    </span>
                  ) : (
                    <Button
                      size="small"
                      disabled={saving}
                      aria-label={formatMessage(
                        'pages.system.notices.inbox.actions.markReadAria',
                        'Mark {title} read',
                        { title: notice.title },
                      )}
                      onClick={() => void markRead(notice.id)}
                    >
                      {formatMessage(
                        'pages.system.notices.inbox.actions.markRead',
                        'Mark read',
                      )}
                    </Button>
                  )}
                </article>
              ))}
            </>
          ) : (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />
          ))
        )}
      </Drawer>
    </>
  );
}
