import type {
  StudioGroup,
  StudioModule,
  StudioQuery,
  StudioReport,
} from '@opencore/sdk';
import {
  Button,
  Card,
  Flex,
  Form,
  Select,
  Statistic,
  Table,
  Typography,
} from 'antd';
import { useCallback, useState } from 'react';
import { studio, token } from './client';
import { useStudioText, type StudioText } from './messages';
import { LoadFailure, useResource } from './resource';
import { filterQuery } from './workspace';
import styles from './studio.less';

type Props = { module: StudioModule; query: StudioQuery };
type Selection = Pick<StudioReport, 'groupBy' | 'sumField'>;

function dimensions(module: StudioModule, selection: Selection, t: StudioText) {
  const label = (key: string) =>
    module.definition.fields.find((f) => f.key === key)?.label;
  return {
    group: label(selection.groupBy),
    sum: selection.sumField ? label(selection.sumField) : t('sum'),
  };
}

function Result({ module, query, report }: { report: StudioReport } & Props) {
  const t = useStudioText();
  const { data, failed, retry, loading } = useResource(
    useCallback(
      () =>
        studio.report(token(), module.id, {
          report,
          query: filterQuery(query),
        }),
      [module.id, report, query],
    ),
  );
  if (failed) return <LoadFailure retry={retry} />;
  const field = module.definition.fields.find((f) => f.key === report.groupBy);
  const name = (value: string) => {
    if (!value) return t('missing');
    if (field?.kind === 'boolean' && (value === 'true' || value === 'false'))
      return t(value === 'true' ? 'yes' : 'no');
    return value;
  };
  const { group, sum } = dimensions(module, report, t);
  return (
    <Flex vertical gap="middle" data-testid="studio-report-result">
      {data && (
        <div className={styles.statGrid}>
          <Statistic title={t('count')} value={data.count} />
          {data.sum !== undefined && (
            <Statistic title={`${t('sum')} · ${sum}`} value={data.sum} />
          )}
        </div>
      )}
      <Table<StudioGroup>
        size="small"
        loading={loading}
        dataSource={data?.groups ?? []}
        rowKey="label"
        scroll={{ x: 410 }}
        columns={[
          { title: group, dataIndex: 'label', render: name },
          { title: t('count'), dataIndex: 'count', align: 'right' },
          ...(report.sumField
            ? [{ title: sum, dataIndex: 'sum', align: 'right' as const }]
            : []),
        ]}
        pagination={{
          pageSize: 10,
          showSizeChanger: false,
          hideOnSinglePage: true,
        }}
      />
    </Flex>
  );
}

export function Report({ module, query }: Props) {
  const t = useStudioText();
  const { fields, reports } = module.definition;
  const initial = reports[0] ?? { groupBy: fields[0].key, name: t('report') };
  const [report, run] = useState<StudioReport>(initial);
  const [form] = Form.useForm<Selection>();
  const fieldsForSelect = fields.map((f) => ({ label: f.label, value: f.key }));
  const numbers = fields
    .filter((f) => f.kind === 'number')
    .map((f) => ({ label: f.label, value: f.key }));
  return (
    <Card size="small">
      <Flex vertical gap="middle">
        <Typography.Text type="secondary">{t('reportHint')}</Typography.Text>
        {reports.length > 0 && (
          <Flex wrap align="center" gap="small">
            <Typography.Text>{t('presets')}</Typography.Text>
            {reports.map((preset) => (
              <Button
                key={preset.name}
                type={preset.name === report.name ? 'primary' : 'default'}
                onClick={() => {
                  form.setFieldsValue({
                    groupBy: preset.groupBy,
                    sumField: preset.sumField,
                  });
                  run({ ...preset });
                }}
              >
                {preset.name}
              </Button>
            ))}
          </Flex>
        )}
        <Form
          layout="vertical"
          form={form}
          initialValues={initial}
          onFinish={({ groupBy, sumField }) =>
            run({
              name: t('report'),
              groupBy,
              ...(sumField ? { sumField } : {}),
            })
          }
        >
          <div className={styles.filters} style={{ alignItems: 'end' }}>
            <Form.Item
              label={t('groupBy')}
              name="groupBy"
              style={{ marginBottom: 0 }}
              rules={[{ required: true }]}
            >
              <Select
                data-testid="studio-report-group"
                options={fieldsForSelect}
              />
            </Form.Item>
            <Form.Item
              label={t('sumField')}
              name="sumField"
              style={{ marginBottom: 0 }}
            >
              <Select
                data-testid="studio-report-sum"
                allowClear
                placeholder={t('countOnly')}
                options={numbers}
                disabled={!numbers.length}
              />
            </Form.Item>
            <Button
              type="primary"
              htmlType="submit"
              data-testid="studio-report-run"
            >
              {t('run')}
            </Button>
          </div>
        </Form>
        <Result module={module} query={query} report={report} />
      </Flex>
    </Card>
  );
}
