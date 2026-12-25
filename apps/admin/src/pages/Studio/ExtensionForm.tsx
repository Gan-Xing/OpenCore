import {
  CheckCircleOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import type {
  ExtensionEntry,
  ExtensionManifest,
  ExtensionInstall,
  ExtensionPreview,
  StudioCatalog,
} from '@opencore/sdk';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Divider,
  Drawer,
  Flex,
  Form,
  Input,
  Radio,
  Select,
  Tag,
  Typography,
  message,
} from 'antd';
import { useState } from 'react';
import { studio, token } from './client';
import { useExtensionText } from './extension-text';
import {
  chooseRoles,
  installDefaults,
  readyToCheck,
  duplicateMember,
} from './extension-state';
import { localApprovers } from './template-state';
import { useTemplateText } from './template-messages';
import { useStudioText } from './messages';
import styles from './Extensions.less';

export type PackageAction = {
  manifest: ExtensionManifest;
  current?: ExtensionEntry;
  rebind?: boolean;
  digest?: string | null;
};
interface Props extends PackageAction {
  catalog: StudioCatalog;
  onClose: () => void;
  onSaved: () => void;
}
export function PackageOverview({
  manifest: m,
}: {
  manifest: ExtensionManifest;
}) {
  const { t } = useExtensionText();
  const s = useStudioText();
  return (
    <Flex vertical gap="small">
      <div className={styles.line}>
        <Typography.Text strong className={styles.wrap}>
          {m.name}
        </Typography.Text>
        <Typography.Text type="secondary" className={styles.wrap}>
          {m.publisher}/{m.code} · v{m.version}
        </Typography.Text>
      </div>
      {m.description && (
        <Typography.Text type="secondary" className={styles.wrap}>
          {m.description}
        </Typography.Text>
      )}
      <Descriptions size="small" column={1} className={styles.wrap}>
        <Descriptions.Item label={t('range')}>
          {m.engine.min} – {m.engine.maxExclusive}
        </Descriptions.Item>
        {!!m.requires.length && (
          <Descriptions.Item label={s('dependencies')}>
            {m.requires
              .map(
                (d) =>
                  d.publisher +
                  '/' +
                  d.code +
                  ' [' +
                  d.range.min +
                  ', ' +
                  d.range.maxExclusive +
                  ')',
              )
              .join(' · ')}
          </Descriptions.Item>
        )}
        <Descriptions.Item label={s('fields')}>
          {m.fields.map((f) => f.label + (f.required ? ' *' : '')).join(' · ')}
        </Descriptions.Item>
        {!!m.rules.length && (
          <Descriptions.Item label={t('rules')}>
            {m.rules.map((r) => r.message).join(' · ')}
          </Descriptions.Item>
        )}
        {!!m.pivots.length && (
          <Descriptions.Item label={t('pivot')}>
            {m.pivots.map((p) => p.name).join(' · ')}
          </Descriptions.Item>
        )}
        {!!m.events.length && (
          <Descriptions.Item label={t('events')}>
            {m.events.map(t).join(' · ')}
          </Descriptions.Item>
        )}
      </Descriptions>
      {m.workflow?.stages.map((stage, index) => (
        <Flex gap="small" key={stage.name} align="center" wrap>
          <Tag color="blue">
            {index + 1} · {t(stage.mode)}
            {stage.required ? ' ' + stage.required : ''}
          </Tag>
          <Typography.Text className={styles.wrap}>
            {stage.name} · {stage.reviewers.join(' / ')}
          </Typography.Text>
          {stage.when && (
            <Typography.Text type="secondary" className={styles.wrap}>
              {t(stage.when.match === 'any' ? 'whenAny' : 'whenAll')} ·{' '}
              {stage.when.conditions
                .map((c) =>
                  [
                    m.fields.find((f) => f.key === c.field)?.label,
                    t(c.op),
                    String(c.value),
                  ].join(' '),
                )
                .join(' / ')}
            </Typography.Text>
          )}
        </Flex>
      ))}
    </Flex>
  );
}
function Bindings({
  form,
  update,
  catalog,
}: {
  form: ExtensionInstall;
  update: (form: ExtensionInstall) => void;
  catalog: StudioCatalog;
}) {
  const { t } = useExtensionText(),
    s = useStudioText(),
    { t: template } = useTemplateText();
  const options = (roles: StudioCatalog['roles']) =>
    roles.map((r) => ({ value: r.code, label: r.name + ' (' + r.code + ')' }));
  const members = localApprovers(catalog, form.readRoles);
  const readers = form.readRoles.filter((r) => !form.writeRoles.includes(r));
  return (
    <Form layout="vertical">
      <Typography.Paragraph type="secondary">
        {t('installerHint')}
      </Typography.Paragraph>
      {!catalog.roles.some((r) => r.canWrite) && (
        <Alert type="warning" showIcon title={template('noWriter')} />
      )}
      <div className={styles.fieldGrid}>
        <Form.Item required label={template('writers')}>
          <Select
            data-testid="studio-ext-writers"
            aria-label={template('writers')}
            mode="multiple"
            allowClear
            showSearch={{ optionFilterProp: 'label' }}
            value={form.writeRoles}
            placeholder={template('chooseRole')}
            options={options(catalog.roles.filter((r) => r.canWrite))}
            onChange={(w) => update(chooseRoles(catalog, form, w, readers))}
          />
        </Form.Item>
        <Form.Item label={template('readers')}>
          <Select
            data-testid="studio-ext-readers"
            aria-label={template('readers')}
            mode="multiple"
            allowClear
            showSearch={{ optionFilterProp: 'label' }}
            value={readers}
            placeholder={template('chooseRole')}
            options={options(
              catalog.roles.filter(
                (r) => r.canRead && !form.writeRoles.includes(r.code),
              ),
            )}
            onChange={(r) =>
              update(chooseRoles(catalog, form, form.writeRoles, r))
            }
          />
        </Form.Item>
        <Form.Item label={s('dataScope')} required>
          <Radio.Group
            data-testid="studio-ext-scope"
            value={form.scope}
            options={(['own', 'all'] as const).map((x) => ({
              label: s(x),
              value: x,
            }))}
            onChange={(e) => update({ ...form, scope: e.target.value })}
          />
        </Form.Item>
      </div>
      {!!form.bindings.length && (
        <>
          <Divider />
          <Typography.Paragraph type="secondary">
            {t('bindingsHint')}
          </Typography.Paragraph>
          {!members.length && (
            <Alert type="warning" showIcon title={template('noReviewer')} />
          )}
          <div className={styles.fieldGrid}>
            {form.bindings.map((b, i) => (
              <Form.Item key={b.slot} label={b.slot} required>
                <Select
                  data-testid={'studio-ext-slot-' + b.slot}
                  aria-label={b.slot}
                  placeholder={t('member')}
                  showSearch={{ optionFilterProp: 'label' }}
                  value={b.userId || undefined}
                  options={members.map((p) => ({ value: p.id, label: p.name }))}
                  onChange={(id) =>
                    update({
                      ...form,
                      bindings: form.bindings.map((a, j) =>
                        i === j ? { ...a, userId: id } : a,
                      ),
                    })
                  }
                />
              </Form.Item>
            ))}
          </div>
        </>
      )}
    </Form>
  );
}

export function ExtensionForm({
  catalog,
  manifest,
  current,
  rebind,
  digest,
  onClose,
  onSaved,
}: Props) {
  const { t } = useExtensionText(),
    s = useStudioText(),
    { t: template } = useTemplateText();
  const [form, set] = useState(() =>
    installDefaults(catalog, manifest, current),
  );
  const [preview, show] = useState<ExtensionPreview>();
  const [error, setError] = useState(false);
  const [busy, save] = useState(false);
  const action = rebind ? 'rebind' : current ? 'upgrade' : 'start';
  const [checksum, setChecksum] = useState('');
  const expected = checksum.trim().toLowerCase();
  const mismatch = !!expected && digest !== expected;
  const ready = !mismatch && readyToCheck(catalog, form);
  async function submit() {
    if (busy || !ready) return;
    save(true);
    setError(false);
    try {
      if (rebind) {
        const { revision, bindings, scope, readRoles, writeRoles } = form;
        if (!current) throw Error();
        await studio.rebindExtension(token(), current.moduleId, {
          revision,
          bindings,
          scope,
          readRoles,
          writeRoles,
        });
      } else if (!preview) {
        show(await studio.previewExtension(token(), form));
        return;
      } else await studio.installExtension(token(), form);
      message.success(s('updated'));
      onSaved();
    } catch {
      setError(true);
      show(undefined);
    } finally {
      save(false);
    }
  }
  const member = (id: string) =>
    catalog.people.find((p) => p.id === id)?.name ?? id;
  return (
    <Drawer
      open
      onClose={onClose}
      title={t(rebind ? 'config' : 'review')}
      size={680}
      closable={!busy}
      keyboard={!busy}
      mask={{ closable: !busy }}
      footer={
        <Flex justify="end" gap="small" wrap>
          <Button
            disabled={busy}
            onClick={preview ? () => show(undefined) : onClose}
          >
            {preview ? t('reviewAgain') : s('cancel')}
          </Button>
          <Button
            type="primary"
            data-testid={
              preview || rebind ? 'studio-ext-apply' : 'studio-ext-check'
            }
            disabled={!ready}
            loading={busy}
            onClick={submit}
            icon={
              preview ? <CheckCircleOutlined /> : <SafetyCertificateOutlined />
            }
          >
            {t(preview || rebind ? action : 'check')}
          </Button>
        </Flex>
      }
    >
      <Flex vertical gap="middle">
        <Card size="small">
          <PackageOverview manifest={manifest} />
          {digest === null && (
            <Alert type="warning" title={t('checksumNoCrypto')} showIcon />
          )}
          {digest && (
            <Flex vertical gap="small">
              <Typography.Text
                type="secondary"
                copyable={{ text: digest }}
                className={styles.wrap}
                data-testid="studio-ext-digest"
              >
                SHA-256 · {digest}
              </Typography.Text>
              {!preview && (
                <Input
                  value={checksum}
                  onChange={(e) => setChecksum(e.target.value)}
                  disabled={busy}
                  aria-label={t('checksum')}
                  placeholder={t('checksum')}
                  data-testid="studio-ext-compare"
                  status={mismatch ? 'error' : undefined}
                  allowClear
                />
              )}
              {expected && (
                <Typography.Text
                  type={mismatch ? 'danger' : 'success'}
                  role="status"
                >
                  {t(mismatch ? 'checksumMismatch' : 'checksumMatched')}
                </Typography.Text>
              )}
            </Flex>
          )}
        </Card>
        {preview ? (
          <Flex vertical gap="middle" data-testid="studio-ext-preview">
            <Alert
              type="success"
              showIcon
              title={t('verify')}
              description={t('kept')}
            />
            {preview.localWorkflow && (
              <Alert type="warning" showIcon title={t('skip')} />
            )}
            <Descriptions size="small" column={1} bordered>
              <Descriptions.Item label={s('version')}>
                {preview.previous && preview.previous + ' → '}
                {preview.version}
              </Descriptions.Item>
              <Descriptions.Item label={s('records')}>
                {preview.records}
              </Descriptions.Item>
              <Descriptions.Item label={t('pending')}>
                {preview.pending}
              </Descriptions.Item>
              {(['added', 'removed', 'changed'] as const).map(
                (k) =>
                  preview[k].length > 0 && (
                    <Descriptions.Item key={k} label={t(k)}>
                      {preview[k].join(' · ')}
                    </Descriptions.Item>
                  ),
              )}
              <Descriptions.Item label={s('dataScope')}>
                {s(form.scope)}
              </Descriptions.Item>
              <Descriptions.Item label={template('writers')}>
                {form.writeRoles.join(' · ')}
              </Descriptions.Item>
              <Descriptions.Item label={template('readers')}>
                {form.readRoles
                  .filter((r) => !form.writeRoles.includes(r))
                  .join(' · ') || '—'}
              </Descriptions.Item>
              {form.bindings.map((b) => (
                <Descriptions.Item key={b.slot} label={b.slot}>
                  {member(b.userId)}
                </Descriptions.Item>
              ))}
            </Descriptions>
          </Flex>
        ) : (
          <>
            <Bindings
              catalog={catalog}
              form={form}
              update={(v) => {
                if (busy) return;
                set(v);
                setError(false);
              }}
            />
            <Typography.Text type="secondary">
              {t(
                mismatch
                  ? 'checksumMismatch'
                  : duplicateMember(form)
                    ? 'differentMembers'
                    : !ready
                      ? 'checkRoles'
                      : rebind
                        ? 'saveHelp'
                        : 'previewHint',
              )}
            </Typography.Text>
          </>
        )}
        {error && <Alert type="error" showIcon title={t('checkFailure')} />}
      </Flex>
    </Drawer>
  );
}
