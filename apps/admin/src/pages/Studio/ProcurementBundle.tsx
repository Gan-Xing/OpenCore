import { ApartmentOutlined, ArrowRightOutlined } from '@ant-design/icons';
import type { ProcurementInstall, StudioCatalog } from '@opencore/sdk';
import { useAccess } from '@umijs/max';
import {
  Alert,
  Button,
  Card,
  Flex,
  Form,
  Modal,
  Select,
  Tag,
  Typography,
  message,
} from 'antd';
import { useState } from 'react';
import { studio, token } from './client';
import { useDeliveryText } from './delivery-text';
import { useStudioText } from './messages';
import { useTemplateText } from './template-messages';
import { localApprovers } from './template-state';
import styles from './Extensions.less';

type Props = { catalog: StudioCatalog; onOpen: (code: string) => void };
const slots = [
  'supplierReviewer',
  'purchaseReviewer',
  'financeReviewer',
] as const;
function Batch({ catalog, onOpen, onClose }: Props & { onClose: () => void }) {
  const t = useDeliveryText(),
    s = useStudioText();
  const { t: l } = useTemplateText();
  const [writers, write] = useState<string[]>([]),
    [readers, read] = useState<string[]>([]);
  const [people, assign] = useState<
    Pick<ProcurementInstall, (typeof slots)[number]>
  >({ supplierReviewer: '', purchaseReviewer: '', financeReviewer: '' });
  const [busy, save] = useState(false),
    [failed, warn] = useState(false);
  const readRoles = [...writers, ...readers];
  const candidates = localApprovers(catalog, readRoles);
  const valid =
    !!writers.length &&
    slots.every((k) => candidates.some((p) => p.id === people[k]));
  function change(w: string[], r: string[]) {
    write(w);
    read(r);
    const next = localApprovers(catalog, [...w, ...r]);
    const active = { ...people };
    for (const role of slots)
      if (!next.some((p) => p.id === active[role])) active[role] = '';
    assign(active);
    warn(false);
  }
  async function install() {
    if (!valid || busy) return;
    save(true);
    warn(false);
    try {
      await studio.installProcurement(token(), {
        readRoles,
        writeRoles: writers,
        ...people,
      });
      message.success(t('installed'));
      onOpen('purchase_request');
    } catch {
      warn(true);
      save(false);
    }
  }
  const options = (list: StudioCatalog['roles']) =>
    list.map((r) => ({ value: r.code, label: r.name + ' · ' + r.code }));
  const eligible = catalog.roles.filter((r) => r.canWrite);
  return (
    <Modal
      open
      title={t('suite')}
      width={620}
      onCancel={onClose}
      mask={{ closable: !busy }}
      closable={!busy}
      keyboard={!busy}
      cancelButtonProps={{ disabled: busy }}
      okButtonProps={{
        disabled: !valid,
        ...{ 'data-testid': 'studio-suite-save' },
      }}
      confirmLoading={busy}
      onOk={install}
      okText={t('installation')}
      cancelText={s('cancel')}
    >
      <Flex vertical gap="small" data-testid="studio-suite-form">
        <Typography.Text type="secondary">{t('installedHint')}</Typography.Text>
        <Form component={false} layout="vertical" disabled={busy}>
          <div className={styles.fieldGrid}>
            <Form.Item label={l('writers')} required>
              <Select
                mode="multiple"
                maxTagCount="responsive"
                aria-label={l('writers')}
                placeholder={l('chooseRole')}
                data-testid="studio-suite-writers"
                options={options(eligible)}
                value={writers}
                showSearch={{ optionFilterProp: 'label' }}
                onChange={(value) =>
                  change(
                    value,
                    readers.filter((r) => !value.includes(r)),
                  )
                }
              />
            </Form.Item>
            <Form.Item label={l('readers')}>
              <Select
                mode="multiple"
                maxTagCount="responsive"
                aria-label={l('readers')}
                data-testid="studio-suite-readers"
                placeholder={l('chooseRole')}
                showSearch={{ optionFilterProp: 'label' }}
                options={options(
                  catalog.roles.filter(
                    (r) => r.canRead && !writers.includes(r.code),
                  ),
                )}
                value={readers}
                onChange={(value) => change(writers, value)}
              />
            </Form.Item>
          </div>
          <Typography.Text type="secondary">{l('rolesHint')}</Typography.Text>
          {(!eligible.length || !candidates.length) && (
            <Alert
              type="warning"
              showIcon
              title={l(eligible.length ? 'noReviewer' : 'noWriter')}
            />
          )}
          {slots.map((key, i) => (
            <Form.Item
              key={key}
              required
              label={t(key)}
              style={{ marginBottom: 0 }}
            >
              <Select
                aria-label={t(key)}
                data-testid={'studio-suite-person-' + i}
                showSearch={{ optionFilterProp: 'label' }}
                placeholder={l('choose')}
                options={candidates.map((p) => ({
                  label: p.name,
                  value: p.id,
                }))}
                value={people[key] || undefined}
                onChange={(id) => {
                  assign({ ...people, [key]: id });
                  warn(false);
                }}
              />
            </Form.Item>
          ))}
        </Form>
        {failed && <Alert type="error" title={t('error')} showIcon />}
      </Flex>
    </Modal>
  );
}
export function ProcurementBundle(props: Props) {
  const [open, show] = useState(false);
  const t = useDeliveryText();
  const access = useAccess();
  if (!access.canInstallStudio || !access.canManageStudio) return null;
  const supplier = props.catalog.modules.find((m) => m.code === 'supplier'),
    purchase = props.catalog.modules.find((m) => m.code === 'purchase_request');
  const ready =
    supplier?.status === 'enabled' &&
    purchase?.status === 'enabled' &&
    purchase.definition.dependencies.includes('supplier') &&
    supplier.template?.source === 'builtin' &&
    purchase.template?.source === 'builtin';
  return (
    <Card size="small">
      <div className={styles.line}>
        <Flex vertical gap={6} style={{ flex: '1 1 280px' }}>
          <Flex align="center" gap={6} wrap>
            <ApartmentOutlined />
            <Typography.Text strong>{t('suite')}</Typography.Text>
            <Tag color="blue">1 · {t('supplier')}</Tag>
            <ArrowRightOutlined />
            <Tag color="blue">2 · {t('purchase')}</Tag>
          </Flex>
          <Typography.Text type="secondary">
            {t(
              ready
                ? 'installed'
                : supplier || purchase
                  ? 'existing'
                  : 'suiteHint',
            )}
          </Typography.Text>
        </Flex>
        {ready ? (
          <Button onClick={() => props.onOpen('purchase_request')}>
            {t('open')}
          </Button>
        ) : (
          <Button
            data-testid="studio-suite"
            disabled={!!(supplier || purchase)}
            onClick={() => show(true)}
          >
            {t('configure')}
          </Button>
        )}
      </div>
      {open && <Batch {...props} onClose={() => show(false)} />}
    </Card>
  );
}
