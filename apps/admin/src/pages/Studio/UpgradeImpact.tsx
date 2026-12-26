import { AuditOutlined, DownloadOutlined } from '@ant-design/icons';
import { impactActions, type ImpactReport } from '@opencore/sdk';
import {
  Alert,
  Button,
  Card,
  Drawer,
  Empty,
  Flex,
  Input,
  Skeleton,
  Tag,
  Typography,
} from 'antd';
import { useCallback, useState } from 'react';
import { studio, token } from './client';
import { useDeliveryText } from './delivery-text';
import { useExtensionText } from './extension-text';
import { useResource, LoadFailure } from './resource';
import { downloadJson } from './workspace';
import styles from './Extensions.less';

function Results({ data }: { data: ImpactReport }) {
  const t = useDeliveryText();
  const { english } = useExtensionText();
  const download = () => {
    const steps = data.steps.map((s) => ({
      ...s,
      actions: s.issues.map((i) => impactActions[i][english ? 'en' : 'zh']),
    }));
    downloadJson(
      'upgrade-' + data.engine + '.json',
      JSON.stringify({ ...data, steps }, null, 2),
    );
  };
  if (!data.steps.length) return <Empty description={t('nothing')} />;
  return (
    <>
      <div className={styles.line}>
        <Flex
          gap={6}
          align="center"
          wrap
          data-testid="studio-impact-summary"
          aria-live="polite"
        >
          <Typography.Text strong>v{data.engine}</Typography.Text>
          <Tag color={data.blocked ? 'error' : 'success'}>
            {data.blocked ? t('blocked') + ' ' + data.blocked : t('ready')}
          </Tag>
          <Tag>
            {t('pending')} {data.pending}
          </Tag>
        </Flex>
        <Button
          icon={<DownloadOutlined />}
          data-testid="studio-impact-download"
          onClick={download}
        >
          {t('impactDownload')}
        </Button>
      </div>
      <Typography.Text strong>{t('order')}</Typography.Text>
      {data.steps.map((step, i) => (
        <Card
          size="small"
          key={step.code}
          data-testid={'studio-impact-item-' + step.code}
        >
          <Flex vertical gap="small" className={styles.wrap}>
            <div className={styles.line}>
              <Typography.Text strong>
                {i + 1} · {step.publisher && step.publisher + '/'}
                {step.code}
                {step.version && ' v' + step.version}
              </Typography.Text>
              <Flex wrap gap={4}>
                <Tag
                  color={
                    step.blocking
                      ? 'error'
                      : step.issues.length
                        ? 'warning'
                        : step.enabled
                          ? 'success'
                          : 'default'
                  }
                >
                  {t(
                    step.blocking
                      ? 'blocked'
                      : step.issues.length
                        ? 'review'
                        : step.enabled
                          ? 'ready'
                          : 'inactive',
                  )}
                </Tag>
                <Tag>
                  {t('pending')} {step.pending}
                </Tag>
              </Flex>
            </div>
            {step.engine && (
              <Typography.Text type="secondary">
                API ≥ {step.engine.min} · API &lt; {step.engine.maxExclusive}
              </Typography.Text>
            )}
            {step.requires.map((d) => (
              <Typography.Text key={d.code} type="secondary">
                {t('dependencies')} · {d.publisher}/{d.code} [{d.range.min},{' '}
                {d.range.maxExclusive})
              </Typography.Text>
            ))}
            {step.issues.map((issue) => (
              <Alert
                key={issue}
                type={step.blocking ? 'error' : 'warning'}
                showIcon
                title={impactActions[issue][english ? 'en' : 'zh']}
              />
            ))}
          </Flex>
        </Card>
      ))}
    </>
  );
}
function Assessment({ current }: { current: string }) {
  const t = useDeliveryText();
  const [value, edit] = useState(current);
  const [engine, change] = useState(current);
  const { data, loading, failed, retry } = useResource(
    useCallback(() => studio.impact(token(), { engine }), [engine]),
  );
  const valid = /^(0|[1-9][0-9]{0,5})(\.(0|[1-9][0-9]{0,5})){2}$/.test(
    value.trim(),
  );
  const run = () => {
    if (valid && !loading) {
      if (engine === value.trim()) retry();
      else change(value.trim());
    }
  };
  return (
    <Flex vertical gap="middle">
      <Typography.Text type="secondary">{t('engineHint')}</Typography.Text>
      <Flex align="center" gap="small" wrap>
        <Typography.Text strong>{t('engine')}</Typography.Text>
        <Input
          style={{ maxWidth: 180 }}
          aria-label={t('engine')}
          data-testid="studio-impact-engine"
          value={value}
          maxLength={20}
          onChange={(e) => edit(e.target.value)}
          onPressEnter={run}
        />
        <Button
          type="primary"
          data-testid="studio-impact-run"
          disabled={!valid}
          loading={loading}
          onClick={run}
        >
          {t('run')}
        </Button>
      </Flex>
      {!valid ? (
        <Typography.Text type="danger">{t('invalidEngine')}</Typography.Text>
      ) : loading ? (
        <Skeleton active />
      ) : failed ? (
        <LoadFailure retry={retry} />
      ) : data && data.engine === value.trim() ? (
        <Results data={data} />
      ) : null}
    </Flex>
  );
}
export function UpgradeImpact({ engine }: { engine: string }) {
  const t = useDeliveryText();
  const [open, show] = useState(false);
  return (
    <>
      <Button
        data-testid="studio-impact"
        icon={<AuditOutlined />}
        onClick={() => show(true)}
      >
        {t('impact')}
      </Button>
      {open && (
        <Drawer open size={720} title={t('impact')} onClose={() => show(false)}>
          <Assessment current={engine} />
        </Drawer>
      )}
    </>
  );
}
