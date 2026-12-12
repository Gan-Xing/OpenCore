import type {
  StudioAction,
  StudioCatalog,
  StudioModule,
  StudioRecord,
  StudioValue,
  StudioValues,
} from '@opencore/sdk';
import { useIntl } from '@umijs/max';
import {
  Button,
  Descriptions,
  Drawer,
  Flex,
  Form,
  Input,
  Modal,
  Spin,
  Tag,
  Timeline,
  Typography,
  message,
} from 'antd';
import { useCallback, useState } from 'react';
import { FieldForm } from './FieldForm';
import { studio, token } from './client';
import { type StudioText, useStudioText } from './messages';
import { LoadFailure, useResource } from './resource';
import { recordValues } from './workspace';
import styles from './studio.less';

export function display(value: StudioValue | undefined, t: StudioText) {
  if (typeof value === 'boolean') return t(value ? 'yes' : 'no');
  return value ?? '—';
}

export function person(
  catalog: StudioCatalog,
  row: StudioRecord,
  id: string,
  t: StudioText,
) {
  return (
    catalog.people.find((p) => p.id === id)?.name ??
    row.people?.find((p) => p.id === id)?.name ??
    (id === catalog.userId ? t('me') : id)
  );
}

export function ReviewStatus({
  row,
  catalog,
}: {
  row: StudioRecord;
  catalog: StudioCatalog;
}) {
  const t = useStudioText();
  const step = row.status === 'pending' && row.steps[row.stepIndex];
  return (
    <Flex vertical gap={4} align="start">
      <Tag
        color={
          {
            draft: 'default',
            pending: 'blue',
            rejected: 'red',
            returned: 'gold',
            approved: 'green',
          }[row.status]
        }
      >
        {t(row.status)}
      </Tag>
      {step && (
        <Typography.Text type="secondary">
          {step.name} · {person(catalog, row, step.approverId, t)}
        </Typography.Text>
      )}
    </Flex>
  );
}

type ChangeProps = {
  module: StudioModule;
  onCancel: () => void;
  onChanged: () => void;
};

export function Editor({
  module,
  row,
  onCancel,
  onChanged,
}: ChangeProps & { row?: StudioRecord }) {
  const t = useStudioText();
  const [form] = Form.useForm<{ values: StudioValues }>();
  const [saving, setSaving] = useState(false);
  const save = async ({ values: input }: { values: StudioValues }) => {
    if (saving) return;
    setSaving(true);
    const body = {
      version: module.version,
      values: recordValues(module.definition.fields, input),
    };
    try {
      if (row)
        await studio.update(token(), module.id, row.id, {
          ...body,
          revision: row.revision,
        });
      else await studio.create(token(), module.id, body);
      message.success(t('saved'));
      onChanged();
    } catch {
      setSaving(false);
    }
  };
  return (
    <Modal
      open
      title={`${row ? t('edit') : t('newRow')} · ${module.definition.name}`}
      onCancel={onCancel}
      closable={!saving}
      mask={{ closable: !saving }}
      keyboard={!saving}
      footer={
        <Flex gap="small" justify="end">
          <Button onClick={onCancel} disabled={saving}>
            {t('cancel')}
          </Button>
          <Button
            type="primary"
            onClick={() => form.submit()}
            loading={saving}
            data-testid="studio-row-save"
          >
            {t('save')}
          </Button>
        </Flex>
      }
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{ values: row?.values ?? {} }}
        onFinish={save}
        scrollToFirstError
      >
        <FieldForm fields={module.definition.fields} />
      </Form>
    </Modal>
  );
}

export function Review({
  module,
  row,
  action,
  onCancel,
  onChanged,
}: ChangeProps & { row: StudioRecord; action: StudioAction }) {
  const t = useStudioText();
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState(false);
  const send = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await studio.transition(token(), module.id, row.id, {
        action,
        revision: row.revision,
        ...(comment.trim() ? { comment: comment.trim() } : {}),
      });
      message.success(t('updated'));
      onChanged();
    } catch {
      setSaving(false);
    }
  };
  return (
    <Modal
      open
      title={`${t(action)} · ${module.definition.name}`}
      onCancel={onCancel}
      closable={!saving}
      keyboard={!saving}
      mask={{ closable: !saving }}
      footer={
        <Flex justify="end" gap="small">
          <Button onClick={onCancel} disabled={saving}>
            {t('cancel')}
          </Button>
          <Button
            type="primary"
            danger={action === 'reject'}
            onClick={send}
            loading={saving}
            data-testid="studio-transition-save"
          >
            {t('confirm')}
          </Button>
        </Flex>
      }
    >
      <Flex vertical gap="small">
        <Descriptions size="small" column={1}>
          {module.definition.fields.slice(0, 3).map((f) => (
            <Descriptions.Item key={f.key} label={f.label}>
              <span className={styles.wrap}>
                {display(row.values[f.key], t)}
              </span>
            </Descriptions.Item>
          ))}
        </Descriptions>
        {action === 'submit' && (
          <Typography.Text type="secondary">
            {t('approvalHint')}
          </Typography.Text>
        )}
        <Input.TextArea
          placeholder={t('comment')}
          aria-label={t('comment')}
          maxLength={500}
          showCount
          rows={3}
          onChange={(e) => setComment(e.target.value)}
          data-testid="studio-comment"
        />
      </Flex>
    </Modal>
  );
}

export function Detail({
  module,
  catalog,
  id,
  onClose,
}: {
  module: StudioModule;
  catalog: StudioCatalog;
  id: string;
  onClose: () => void;
}) {
  const t = useStudioText();
  const { locale } = useIntl();
  const {
    data: row,
    failed,
    retry,
  } = useResource(
    useCallback(() => studio.get(token(), module.id, id), [module.id, id]),
  );
  return (
    <Drawer
      open
      onClose={onClose}
      title={`${t('rowDetails')} · ${module.definition.name}`}
      size={530}
    >
      {failed ? (
        <LoadFailure retry={retry} />
      ) : !row ? (
        <Spin />
      ) : (
        <Flex vertical gap="middle" data-testid="studio-details">
          <Descriptions size="small" column={1} bordered>
            {module.definition.fields.map((f) => (
              <Descriptions.Item label={f.label} key={f.key}>
                <span className={styles.wrap}>
                  {display(row.values[f.key], t)}
                </span>
              </Descriptions.Item>
            ))}
            <Descriptions.Item label={t('createdBy')}>
              {person(catalog, row, row.createdBy, t)}
            </Descriptions.Item>
            <Descriptions.Item label={t('updatedAt')}>
              {new Date(row.updatedAt).toLocaleString(locale)}
            </Descriptions.Item>
            <Descriptions.Item label={t('version')}>
              v{row.version}
            </Descriptions.Item>
            {Boolean(
              row.steps.length ||
              module.definition.steps.length ||
              row.history.length,
            ) && (
              <Descriptions.Item label={t('status')}>
                <ReviewStatus row={row} catalog={catalog} />
              </Descriptions.Item>
            )}
          </Descriptions>
          {!!row.steps.length && (
            <Typography.Text>
              {t('steps')} · {row.steps.map((s) => s.name).join(' → ')}
            </Typography.Text>
          )}
          {row.history.length > 0 && (
            <>
              <Typography.Title level={5}>{t('trail')}</Typography.Title>
              <Timeline
                items={row.history.map((h) => ({
                  color: h.action === 'reject' ? 'red' : 'blue',
                  content: (
                    <Flex vertical>
                      <Typography.Text strong>
                        {t(h.action)}
                        {h.step ? ` · ${h.step}` : ''}
                      </Typography.Text>
                      <Typography.Text type="secondary">
                        {person(catalog, row, h.actorId, t)} ·{' '}
                        {new Date(h.at).toLocaleString(locale)}
                      </Typography.Text>
                      {h.comment && (
                        <span className={styles.wrap}>{h.comment}</span>
                      )}
                    </Flex>
                  ),
                }))}
              />
            </>
          )}
        </Flex>
      )}
    </Drawer>
  );
}
