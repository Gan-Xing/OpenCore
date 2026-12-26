import { ApiOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import type {
  ExtensionInventory,
  SignalKind,
  StudioCatalog,
  SubscriptionList,
  SubscriptionView,
} from '@opencore/sdk';
import {
  Alert,
  Button,
  Card,
  Drawer,
  Empty,
  Flex,
  Form,
  Input,
  Popconfirm,
  Select,
  Skeleton,
  Tag,
  Typography,
  message,
} from 'antd';
import { useCallback, useState } from 'react';
import { studio, token } from './client';
import { useDeliveryText } from './delivery-text';
import { useStudioText } from './messages';
import { useExtensionText } from './extension-text';
import { LoadFailure, useResource } from './resource';
import styles from './Extensions.less';

type Props = { catalog: StudioCatalog; inventory: ExtensionInventory };
const statusColor = {
  active: 'success',
  paused: 'warning',
  expired: 'error',
  unavailable: 'default',
};
function Editor({
  data,
  inventory,
  grant,
  onClose,
  onDone,
}: Pick<Props, 'inventory'> & {
  data: SubscriptionList;
  grant?: SubscriptionView;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useDeliveryText(),
    s = useStudioText(),
    { t: e } = useExtensionText();
  const [busy, save] = useState(false),
    [failed, warn] = useState(false);
  const sources = inventory.items.filter(
    (i) => i.status === 'enabled' && i.manifest.events.length,
  );
  const [source, select] = useState(
    grant?.moduleId ?? (sources.length === 1 ? sources[0].moduleId : undefined),
  );
  const target = sources.find((i) => i.moduleId === source);
  const [userId, choose] = useState<string | undefined>(grant?.userId);
  const candidates = data.candidates.filter((p) =>
    p.modules.includes(source ?? ''),
  );
  const [name, rename] = useState(grant?.name ?? '');
  const [events, subscribe] = useState<SignalKind[]>(
    grant?.events.filter((event) => target?.manifest.events.includes(event)) ??
      [],
  );
  const [expires, edit] = useState(() => {
    if (!grant || Date.parse(grant.expiresAt) <= Date.now()) return '';
    const date = new Date(grant.expiresAt);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
  });
  const valid = Date.parse(expires) > Date.now();
  const ready =
    valid &&
    !!name.trim() &&
    target &&
    events.length > 0 &&
    candidates.some((p) => p.id === userId);
  async function submit() {
    if (
      !ready ||
      busy ||
      !source ||
      !userId ||
      Date.parse(expires) <= Date.now()
    )
      return;
    save(true);
    warn(false);
    try {
      await studio.grantSubscription(token(), source, {
        name: name.trim(),
        userId,
        events,
        expiresAt: new Date(expires).toISOString(),
        revision: grant?.revision ?? 0,
      });
      message.success(s('updated'));
      onDone();
    } catch {
      save(false);
      warn(true);
    }
  }
  return (
    <Drawer
      open
      size={510}
      title={t(grant ? 'renew' : 'newPartner')}
      onClose={onClose}
      closable={!busy}
      mask={{ closable: !busy }}
      keyboard={!busy}
      footer={
        <Flex wrap justify="end" gap="small">
          <Button disabled={busy} onClick={onClose}>
            {s('cancel')}
          </Button>
          <Button
            type="primary"
            data-testid="studio-grant-save"
            loading={busy}
            disabled={!ready}
            onClick={submit}
          >
            {t('saveGrant')}
          </Button>
        </Flex>
      }
    >
      <Form layout="vertical" disabled={busy} data-testid="studio-grant-form">
        {grant && (
          <Alert
            title={t('renewHelp')}
            description={t('position') + ' · ' + grant.cursor}
            type="info"
            showIcon
            style={{ marginBottom: 16 }}
          />
        )}
        <Form.Item label={t('source')} required>
          <Select
            disabled={busy || !!grant}
            aria-label={t('source')}
            data-testid="studio-grant-module"
            value={source}
            options={sources.map((i) => ({
              label: i.manifest.name + ' · ' + i.manifest.code,
              value: i.moduleId,
            }))}
            onChange={(id) => {
              select(id);
              choose(undefined);
              subscribe([]);
            }}
          />
        </Form.Item>
        <Form.Item label={t('identity')} required extra={t('identityHint')}>
          <Select
            aria-label={t('identity')}
            disabled={busy || !!grant || !source}
            data-testid="studio-grant-user"
            showSearch={{ optionFilterProp: 'label' }}
            value={userId}
            options={candidates.map((p) => ({
              value: p.id,
              label: p.name,
              disabled:
                !grant &&
                data.items.some(
                  (item) => item.moduleId === source && item.userId === p.id,
                ),
            }))}
            onChange={choose}
          />
        </Form.Item>
        <Form.Item label={t('party')} required>
          <Input
            aria-label={t('party')}
            maxLength={80}
            value={name}
            data-testid="studio-grant-name"
            onChange={(event) => rename(event.target.value)}
          />
        </Form.Item>
        <Form.Item label={t('events')} required>
          <Select
            mode="multiple"
            aria-label={t('events')}
            disabled={busy || !source}
            data-testid="studio-grant-events"
            value={events}
            options={(target?.manifest.events ?? []).map((event) => ({
              label: e(event),
              value: event,
            }))}
            onChange={subscribe}
          />
        </Form.Item>
        <Form.Item
          label={t('expires')}
          required
          validateStatus={expires && !valid ? 'error' : undefined}
          help={expires && !valid ? t('invalidExpiry') : undefined}
        >
          <Input
            type="datetime-local"
            data-testid="studio-grant-expiry"
            aria-label={t('expires')}
            value={expires}
            onChange={(event) => edit(event.target.value)}
          />
        </Form.Item>
        {failed && <Alert type="error" title={t('error')} showIcon />}
      </Form>
    </Drawer>
  );
}
function Board({ catalog, inventory }: Props) {
  const t = useDeliveryText(),
    s = useStudioText(),
    { t: e } = useExtensionText();
  const { data, loading, failed, retry } = useResource(
    useCallback(() => studio.subscriptions(token()), []),
  );
  const [editor, edit] = useState<{ grant?: SubscriptionView }>();
  const [busy, setBusy] = useState('');
  const available = inventory.items.some(
    (m) => m.status === 'enabled' && m.manifest.events.length,
  );
  async function pause(row: SubscriptionView) {
    if (busy) return;
    setBusy(row.moduleId + ':' + row.userId);
    try {
      await studio.pauseSubscription(token(), row.moduleId, {
        userId: row.userId,
        revision: row.revision,
      });
      message.success(s('updated'));
      retry();
    } catch {
      message.error(t('error'));
    } finally {
      setBusy('');
    }
  }
  if (failed) return <LoadFailure retry={retry} />;
  if (!data || loading) return <Skeleton active />;
  return (
    <Flex vertical gap="middle" data-testid="studio-partner-board">
      <Alert showIcon type="info" title={t('partnerHint')} />
      <div className={styles.line}>
        <Typography.Text type="secondary">
          {available ? t('identityHint') : t('noSource')}
        </Typography.Text>
        <Flex gap="small" wrap>
          <Button
            icon={<ReloadOutlined />}
            onClick={retry}
            aria-label={s('refresh')}
          />
          <Button
            type="primary"
            data-testid="studio-grant-add"
            disabled={!available}
            icon={<PlusOutlined />}
            onClick={() => edit({})}
          >
            {t('newPartner')}
          </Button>
        </Flex>
      </div>
      {!data.items.length && <Empty description={t('noGrant')} />}
      {data.items.map((row, i) => {
        const id = row.moduleId + ':' + row.userId;
        const m = inventory.items.find(
          (item) => item.moduleId === row.moduleId,
        );
        const person = catalog.people.find((p) => p.id === row.userId);
        const renewable =
          m?.status === 'enabled' &&
          m.manifest.events.length > 0 &&
          data.candidates.some(
            (p) => p.id === row.userId && p.modules.includes(row.moduleId),
          );
        return (
          <Card key={id} size="small" data-testid={'studio-grant-item-' + i}>
            <Flex vertical gap="small" className={styles.wrap}>
              <div className={styles.line}>
                <Flex wrap gap={6}>
                  <Typography.Text strong>{row.name}</Typography.Text>
                  <Tag color={statusColor[row.status]}>{t(row.status)}</Tag>
                </Flex>
                <Typography.Text type="secondary">
                  {person?.name ?? t('missingMember')}
                </Typography.Text>
              </div>
              <Flex wrap gap={5}>
                <Typography.Text>
                  {m?.manifest.name ?? row.moduleId}
                </Typography.Text>
                {row.events.map((event) => (
                  <Tag key={event}>{e(event)}</Tag>
                ))}
              </Flex>
              <div className={styles.line}>
                <Typography.Text type="secondary">
                  {t('until')} · {new Date(row.expiresAt).toLocaleString()}　
                  {t('position')} · {row.cursor}
                </Typography.Text>
                <Flex wrap gap={6}>
                  {row.status !== 'paused' && (
                    <Popconfirm
                      title={t('pauseConfirm')}
                      okText={s('confirm')}
                      cancelText={s('cancel')}
                      onConfirm={() => pause(row)}
                    >
                      <Button
                        danger
                        data-testid={'studio-grant-pause-' + i}
                        disabled={!!busy}
                        loading={busy === id}
                      >
                        {t('pause')}
                      </Button>
                    </Popconfirm>
                  )}
                  <Button
                    disabled={!!busy || !renewable}
                    onClick={() => edit({ grant: row })}
                    data-testid={'studio-grant-renew-' + i}
                  >
                    {t('renew')}
                  </Button>
                </Flex>
              </div>
            </Flex>
          </Card>
        );
      })}
      {editor && (
        <Editor
          inventory={inventory}
          grant={editor.grant}
          data={data}
          onClose={() => edit(undefined)}
          onDone={() => {
            edit(undefined);
            retry();
          }}
        />
      )}
    </Flex>
  );
}
export function PartnerAccess(props: Props) {
  const t = useDeliveryText();
  const [shown, show] = useState(false);
  return (
    <>
      <Button
        icon={<ApiOutlined />}
        data-testid="studio-partners"
        onClick={() => show(true)}
      >
        {t('partners')}
      </Button>
      {shown && (
        <Drawer
          open
          size={780}
          title={t('partners')}
          onClose={() => show(false)}
        >
          <Board {...props} />
        </Drawer>
      )}
    </>
  );
}
