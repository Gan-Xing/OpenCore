import {
  BranchesOutlined,
  DeleteOutlined,
  EditOutlined,
  PlusOutlined,
} from '@ant-design/icons';
import type {
  StudioCatalog,
  StudioModule,
  StudioFeatures,
  TrialInput,
  TrialResult,
  TrialPath,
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
  Modal,
  Select,
  Tag,
  Typography,
} from 'antd';
import { useState, useRef } from 'react';
import { FieldForm } from './FieldForm';
import { studio, token } from './client';
import { expenseCases, trialApplicants } from './delivery-state';
import { useDeliveryText } from './delivery-text';
import { useExtensionText } from './extension-text';
import { useStudioText } from './messages';
import { recordValues } from './workspace';
import styles from './Extensions.less';

type Sample = TrialInput['samples'][number];
type Row = Sample & { uid: number };
type Props = {
  module: StudioModule;
  catalog: StudioCatalog;
  features: StudioFeatures;
  disabled: boolean;
};
const colors = {
  same: 'default',
  changed: 'blue',
  added: 'orange',
  reduced: 'cyan',
  blocked: 'error',
};
function Path({ path, label }: { path: TrialPath; label: string }) {
  const { t: e, english } = useExtensionText(),
    t = useDeliveryText();
  return (
    <Flex vertical gap={5}>
      <Typography.Text type="secondary">{label}</Typography.Text>
      {path.error ? (
        <Typography.Text type="danger">
          {english ? path.error.en : path.error.zh}
        </Typography.Text>
      ) : !path.stages.length ? (
        <Tag>{t('automatic')}</Tag>
      ) : (
        path.stages.map((stage, i) => (
          <div key={stage.name} className={styles.wrap}>
            <Flex align="center" gap={6} wrap>
              <Typography.Text strong>
                {i + 1} · {stage.name}
              </Typography.Text>
              <Tag>
                {e(stage.mode)}
                {stage.reviewers.length > 1 &&
                  ' · ' + stage.required + '/' + stage.reviewers.length}
              </Tag>
            </Flex>
            <Typography.Text type="secondary">
              {stage.reviewers.map((p) => p.name).join(' / ')}
            </Typography.Text>
          </div>
        ))
      )}
    </Flex>
  );
}
function EditCase({
  module: m,
  initial,
  save,
  close,
}: {
  module: StudioModule;
  initial?: Sample;
  save: (sample: Sample) => void;
  close: () => void;
}) {
  const t = useDeliveryText(),
    s = useStudioText();
  const [form] = Form.useForm<Sample>();
  return (
    <Modal
      open
      title={t(initial ? 'editCase' : 'addCase')}
      onCancel={close}
      width={650}
      okText={s('save')}
      cancelText={s('cancel')}
      okButtonProps={{ ...{ 'data-testid': 'studio-trial-save-case' } }}
      onOk={() => form.submit()}
    >
      <Form
        layout="vertical"
        form={form}
        initialValues={initial}
        onFinish={(sample) =>
          save({
            label: sample.label.trim(),
            values: recordValues(m.definition.fields, sample.values),
          })
        }
      >
        <Form.Item
          required
          label={t('sampleName')}
          name="label"
          rules={[{ required: true, whitespace: true }]}
        >
          <Input maxLength={80} data-testid="studio-trial-label" />
        </Form.Item>
        <div className={styles.fieldGrid}>
          <FieldForm fields={m.definition.fields} rules={m.rules} />
        </div>
      </Form>
    </Modal>
  );
}
export function TrialPanel({ module: m, catalog, features, disabled }: Props) {
  const t = useDeliveryText(),
    s = useStudioText();
  const [open, show] = useState(false);
  const [index, edit] = useState<number>();
  const [samples, setSamples] = useState<Row[]>([]);
  const uid = useRef(0);
  const [result, set] = useState<TrialResult>();
  const [applicantId, choose] = useState<string>();
  const [busy, start] = useState(false),
    [failed, warn] = useState(false);
  const applicants = trialApplicants(catalog, m);
  const cases = expenseCases(m);
  const change = (list: Row[]) => {
    set(undefined);
    setSamples(list);
    warn(false);
  };
  const run = async () => {
    if (!applicantId || busy || !samples.length) return;
    start(true);
    warn(false);
    set(undefined);
    try {
      set(
        await studio.trialApprovals(token(), m.id, {
          features,
          samples: samples.map(({ label, values }) => ({ label, values })),
          applicantId,
          revision: m.revision,
        }),
      );
    } catch {
      warn(true);
    } finally {
      start(false);
    }
  };
  return (
    <>
      <Button
        icon={<BranchesOutlined />}
        disabled={disabled || m.status !== 'enabled'}
        data-testid="studio-trial"
        onClick={() => {
          set(undefined);
          warn(false);
          show(true);
        }}
      >
        {t('trial')}
      </Button>
      {open && (
        <Drawer
          open
          size={910}
          title={t('trial') + ' · ' + m.definition.name}
          onClose={() => show(false)}
          closable={!busy}
          mask={{ closable: !busy }}
          keyboard={!busy}
          footer={
            <div className={styles.line}>
              <Button disabled={busy} onClick={() => show(false)}>
                {t('back')}
              </Button>
              <Button
                type="primary"
                data-testid="studio-trial-run"
                loading={busy}
                disabled={!samples.length || !applicantId}
                onClick={run}
              >
                {t('compare')} · {samples.length}
              </Button>
            </div>
          }
        >
          <Flex vertical gap="middle" data-testid="studio-trial-panel">
            <Alert type="info" showIcon title={t('trialHelp')} />
            <Flex align="center" wrap gap="small">
              <Typography.Text strong>{t('applicant')}</Typography.Text>
              <Select
                aria-label={t('applicant')}
                data-testid="studio-trial-applicant"
                disabled={busy}
                style={{ flex: '1 1 210px', minWidth: 0, maxWidth: 330 }}
                placeholder={t('applicant')}
                showSearch={{ optionFilterProp: 'label' }}
                options={applicants.map((p) => ({
                  label: p.name,
                  value: p.id,
                }))}
                value={applicantId}
                onChange={(id) => {
                  choose(id);
                  set(undefined);
                  warn(false);
                }}
              />
            </Flex>
            {!applicants.length && (
              <Alert type="warning" title={t('noApplicant')} />
            )}
            <div className={styles.line}>
              <Typography.Text type="secondary">
                {t('sampleHint')}
              </Typography.Text>
              <Flex gap="small" wrap>
                {cases.length > 0 && !samples.length && (
                  <Button
                    disabled={busy}
                    data-testid="studio-trial-examples"
                    onClick={() =>
                      change(cases.map((c) => ({ ...c, uid: uid.current++ })))
                    }
                  >
                    {t('samples')}
                  </Button>
                )}
                <Button
                  icon={<PlusOutlined />}
                  data-testid="studio-trial-add"
                  disabled={busy || samples.length >= 30}
                  onClick={() => edit(samples.length)}
                >
                  {t('addCase')}
                </Button>
              </Flex>
            </div>
            {failed && <Alert type="error" showIcon title={t('error')} />}
            {!samples.length && (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={t('addCase')}
              />
            )}
            {samples.map((sample, i) => {
              const item = result?.cases[i];
              return (
                <Card
                  key={sample.uid}
                  size="small"
                  data-testid={'studio-trial-case-' + i}
                >
                  <Flex vertical gap="small">
                    <div className={styles.line}>
                      <Flex
                        align="center"
                        gap="small"
                        wrap
                        className={styles.wrap}
                      >
                        <Typography.Text strong>{sample.label}</Typography.Text>
                        {item && (
                          <Tag
                            data-testid={'studio-trial-outcome-' + i}
                            color={colors[item.outcome]}
                          >
                            {t(item.outcome)}
                          </Tag>
                        )}
                      </Flex>
                      <Flex gap={4}>
                        <Button
                          size="small"
                          type="text"
                          data-testid={'studio-trial-edit-' + i}
                          icon={<EditOutlined />}
                          disabled={busy}
                          onClick={() => edit(i)}
                        >
                          {s('edit')}
                        </Button>
                        <Button
                          size="small"
                          type="text"
                          danger
                          aria-label={s('delete') + ' ' + sample.label}
                          icon={<DeleteOutlined />}
                          disabled={busy}
                          onClick={() =>
                            change(samples.filter((_, j) => j !== i))
                          }
                        />
                      </Flex>
                    </div>
                    {item && (
                      <div className={styles.fieldGrid}>
                        <Path label={t('current')} path={item.current} />
                        <Path label={t('proposed')} path={item.proposed} />
                      </div>
                    )}
                  </Flex>
                </Card>
              );
            })}
          </Flex>
          {index !== undefined && (
            <EditCase
              module={m}
              initial={samples[index]}
              close={() => edit(undefined)}
              save={(sample) => {
                const next = [...samples];
                next[index] = {
                  ...sample,
                  uid: next[index]?.uid ?? uid.current++,
                };
                change(next);
                edit(undefined);
              }}
            />
          )}
        </Drawer>
      )}
    </>
  );
}
