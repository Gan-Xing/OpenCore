import type {
  StudioAction,
  StudioCatalog,
  StudioModule,
  StudioRecord,
  StudioValue,
  StudioValues,
} from '@opencore/sdk';
import { pendingReviewers } from '@opencore/sdk';
import { reviewCandidates } from './extension-state';
import { useExtensionText } from './extension-text';
import extStyles from './Extensions.less';
import { useIntl } from '@umijs/max';
import {
  Button,
  Alert,
  Select,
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
  const { t: ext } = useExtensionText();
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
          <span className={extStyles.wrap}>
            {step.name} ·{' '}
            {pendingReviewers(step)
              .map((id) => person(catalog, row, id, t))
              .join(' / ')}
          </span>
          {step.ballot && (
            <div data-testid="studio-votes" className={extStyles.wrap}>
              {ext(step.ballot.mode)} · {ext('progress')}{' '}
              {step.ballot.approved.length}/{step.ballot.required}
            </div>
          )}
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
        <FieldForm fields={module.definition.fields} rules={module.rules} />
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
  const { t: ext } = useExtensionText();
  const showPlan = !!module.advanced && action === 'submit';
  const reason =
    !!row.steps[row.stepIndex]?.ballot &&
    (action === 'return' || action === 'reject');
  const {
    data: plan,
    failed,
    retry,
  } = useResource(
    useCallback(
      async () =>
        showPlan ? studio.reviewPlan(token(), module.id, row.id) : undefined,
      [module.id, row.id, showPlan],
    ),
  );
  const stale =
    plan && (plan.revision !== row.revision || plan.version !== module.version);
  const [comment, setComment] = useState('');
  const blocked = !!(
    (showPlan && (!plan || stale)) ||
    (reason && !comment.trim())
  );
  const [saving, setSaving] = useState(false);
  const send = async () => {
    if (saving || blocked) return;
    setSaving(true);
    try {
      await studio.transition(token(), module.id, row.id, {
        action,
        ...(action === 'submit' && { moduleVersion: module.version }),
        revision: row.revision,
        ...(comment.trim() ? { comment: comment.trim() } : {}),
      });
      message.success(t('updated'));
      onChanged();
    } catch {
      if (showPlan) retry();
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
            disabled={blocked}
            data-testid="studio-transition-save"
          >
            {t('confirm')}
          </Button>
        </Flex>
      }
    >
      <Flex vertical gap="small">
        <div
          style={{ maxHeight: '40vh', overflow: 'auto' }}
          data-testid="studio-review-record"
        >
          <Descriptions size="small" column={1} bordered>
            {module.definition.fields.map((f) => (
              <Descriptions.Item key={f.key} label={f.label}>
                <span className={styles.wrap}>
                  {display(row.values[f.key], t)}
                </span>
              </Descriptions.Item>
            ))}
          </Descriptions>
        </div>
        {showPlan &&
          (failed ? (
            <LoadFailure retry={retry} />
          ) : stale ? (
            <Alert type="warning" showIcon title={ext('approvalConflict')} />
          ) : !plan ? (
            <Spin />
          ) : (
            <Flex vertical gap="small" data-testid="studio-review-plan">
              <Typography.Text strong>{ext('readyToSubmit')}</Typography.Text>
              {plan.stages.map((stage, i) => (
                <Flex
                  gap="small"
                  wrap
                  key={stage.name}
                  className={extStyles.wrap}
                >
                  <Tag color="blue">
                    {i + 1} · {ext(stage.mode)}
                    {stage.mode === 'quorum' && ' ' + stage.required}
                  </Tag>
                  <span>
                    {stage.name} ·{' '}
                    {stage.reviewers
                      .map((p) => p.name)
                      .join(stage.mode === 'sequential' ? ' → ' : ' / ')}
                  </span>
                </Flex>
              ))}
            </Flex>
          ))}
        {reason && (
          <Typography.Text type="secondary">
            {ext('reasonRequired')}
          </Typography.Text>
        )}
        {action === 'submit' && !showPlan && (
          <Typography.Text type="secondary">
            {t('approvalHint')}
          </Typography.Text>
        )}
        <Input.TextArea
          style={{ marginBottom: 18 }}
          required={reason}
          placeholder={reason ? ext('reason') : t('comment')}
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
  const { t: ext } = useExtensionText();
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
              module.advanced ||
              module.definition.steps.length ||
              row.history.length,
            ) && (
              <Descriptions.Item label={t('status')}>
                <ReviewStatus row={row} catalog={catalog} />
              </Descriptions.Item>
            )}
          </Descriptions>
          {row.steps.some((step) => step.ballot) ? (
            <Flex vertical gap="small" data-testid="studio-review-progress">
              <Typography.Text strong>{t('steps')}</Typography.Text>
              {row.steps.map((step, i) => (
                <Flex vertical gap={4} key={step.name}>
                  <span className={extStyles.wrap}>
                    {i + 1} · {step.name}{' '}
                    {step.ballot &&
                      ' · ' +
                        ext(step.ballot.mode) +
                        ' · ' +
                        step.ballot.approved.length +
                        '/' +
                        step.ballot.required}
                  </span>
                  <div className={extStyles.reviewers}>
                    {step.ballot?.reviewers.map((id) => (
                      <Tag
                        className={extStyles.wrap}
                        key={id}
                        color={
                          step.ballot?.approved.includes(id)
                            ? 'success'
                            : row.status === 'pending' &&
                                row.stepIndex === i &&
                                pendingReviewers(step).includes(id)
                              ? 'processing'
                              : 'default'
                        }
                      >
                        {person(catalog, row, id, t)}
                        {step.ballot?.approved.includes(id) && ' ✓'}
                      </Tag>
                    ))}
                  </div>
                </Flex>
              ))}
            </Flex>
          ) : (
            !!row.steps.length && (
              <Typography.Text>
                {t('steps')} · {row.steps.map((s) => s.name).join(' → ')}
              </Typography.Text>
            )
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
                      {h.from && h.to && (
                        <Typography.Text className={extStyles.wrap}>
                          {person(catalog, row, h.from, t)} →{' '}
                          {person(catalog, row, h.to, t)}
                        </Typography.Text>
                      )}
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

export function Reassign({
  module,
  catalog,
  row,
  onCancel,
  onChanged,
}: ChangeProps & { catalog: StudioCatalog; row: StudioRecord }) {
  const { t } = useExtensionText(),
    s = useStudioText();
  const stage = row.steps[row.stepIndex];
  const waiting = pendingReviewers(stage);
  const [from, choose] = useState(waiting[0]);
  const [to, setTarget] = useState<string>();
  const [reason, setReason] = useState('');
  const [saving, save] = useState(false);
  const candidates = reviewCandidates(
    catalog,
    module.definition.readRoles,
  ).filter(
    (p) => p.id !== row.createdBy && !stage.ballot?.reviewers.includes(p.id),
  );
  const submit = async () => {
    if (saving || !to || !from || !reason.trim()) return;
    save(true);
    try {
      await studio.reassign(token(), module.id, row.id, {
        from,
        to,
        reason: reason.trim(),
        revision: row.revision,
      });
      message.success(s('updated'));
      onChanged();
    } catch {
      save(false);
    }
  };
  return (
    <Modal
      open
      title={t('reassign') + ' · ' + stage.name}
      closable={!saving}
      keyboard={!saving}
      mask={{ closable: !saving }}
      onCancel={onCancel}
      footer={
        <Flex justify="end" wrap gap="small">
          <Button onClick={onCancel} disabled={saving}>
            {s('cancel')}
          </Button>
          <Button
            data-testid="studio-reassign-save"
            type="primary"
            disabled={!to || !from || !reason.trim()}
            loading={saving}
            onClick={submit}
          >
            {s('confirm')}
          </Button>
        </Flex>
      }
    >
      <Typography.Paragraph type="secondary">
        {t('reassignHint')}
      </Typography.Paragraph>
      <Typography.Paragraph strong className={extStyles.wrap}>
        {module.definition.name} ·{' '}
        {display(row.values[module.definition.fields[0].key], s)}
      </Typography.Paragraph>
      <Form layout="vertical" disabled={saving}>
        <Form.Item label={t('from')} required>
          <Select
            aria-label={t('from')}
            data-testid="studio-reassign-from"
            value={from}
            onChange={choose}
            options={waiting.map((id) => ({
              value: id,
              label: person(catalog, row, id, s),
            }))}
          />
        </Form.Item>
        <Form.Item
          label={t('to')}
          required
          extra={!candidates.length ? t('availableMembers') : undefined}
        >
          <Select
            aria-label={t('to')}
            data-testid="studio-reassign-to"
            value={to}
            onChange={setTarget}
            showSearch={{ optionFilterProp: 'label' }}
            options={candidates.map((p) => ({ value: p.id, label: p.name }))}
          />
        </Form.Item>
        <Form.Item label={t('reason')} required>
          <Input.TextArea
            aria-label={t('reason')}
            data-testid="studio-reassign-reason"
            rows={3}
            showCount
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}
