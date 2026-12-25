import { AppstoreOutlined, RightOutlined } from '@ant-design/icons';
import { createStudioClient, type StudioNavigationItem } from '@opencore/sdk';
import { history, useIntl } from '@umijs/max';
import { Alert, Button, Divider, Flex, Popover, Spin, Typography } from 'antd';
import { useEffect, useState } from 'react';
import {
  getRequiredAdminToken,
  opencoreSdkRequest,
} from '@/services/opencore/client';

const client = createStudioClient(opencoreSdkRequest);

// Mount on demand. Closing the popover or switching users/companies discards
// both the old results and any outstanding requests.
function Entries({ close }: { close: () => void }) {
  const intl = useIntl();
  const [items, show] = useState<StudioNavigationItem[]>();
  const [failed, fail] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    Promise.resolve()
      .then(() => client.navigation(getRequiredAdminToken()))
      .then((rows) => {
        if (active) show(rows);
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  const go = (url: string) => {
    close();
    history.push(url);
  };
  return (
    <div style={{ width: 'min(260px,75vw)' }}>
      <Flex vertical gap={2} style={{ maxHeight: '45vh', overflowY: 'auto' }}>
        {failed ? (
          <Alert
            type="error"
            title={intl.formatMessage({ id: 'app.request.failedTitle' })}
            action={
              <Button
                size="small"
                onClick={() => {
                  fail(false);
                  retry((n) => n + 1);
                }}
              >
                {intl.formatMessage({ id: 'app.error.retry' })}
              </Button>
            }
          />
        ) : !items ? (
          <Spin size="small" />
        ) : items.length ? (
          items.map((entry) => (
            <Button
              type="text"
              key={entry.code}
              title={entry.name}
              style={{ justifyContent: 'start' }}
              data-testid={'studio-quick-' + entry.code}
              onClick={() =>
                go('/tools/studio?code=' + encodeURIComponent(entry.code))
              }
            >
              <Typography.Text ellipsis>{entry.name}</Typography.Text>
            </Button>
          ))
        ) : (
          <Typography.Text type="secondary">
            {intl.formatMessage({ id: 'app.header.studioEmpty' })}
          </Typography.Text>
        )}
      </Flex>
      <Divider style={{ margin: '8px 0' }} />
      <Button
        type="link"
        style={{ paddingInline: 4 }}
        onClick={() => go('/tools/studio')}
        data-testid="studio-quick-home"
      >
        {intl.formatMessage({ id: 'app.header.studioHome' })}
        <RightOutlined />
      </Button>
    </div>
  );
}

export function StudioMenu() {
  const intl = useIntl();
  const title = intl.formatMessage({ id: 'app.header.studio' });
  const [open, toggle] = useState(false);
  return (
    <Popover
      title={title}
      trigger="click"
      placement="bottomRight"
      open={open}
      onOpenChange={toggle}
      destroyOnHidden
      content={open ? <Entries close={() => toggle(false)} /> : null}
    >
      <Button
        type="text"
        icon={<AppstoreOutlined />}
        aria-label={title}
        title={title}
        aria-expanded={open}
        data-testid="studio-quick-menu"
      />
    </Popover>
  );
}
