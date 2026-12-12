import {
  AlignLeftOutlined,
  ArrowDownOutlined,
  ArrowUpOutlined,
  CalendarOutlined,
  CheckCircleOutlined,
  DeleteOutlined,
  HolderOutlined,
  MenuOutlined,
  NumberOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons';
import type { StudioField } from '@opencore/sdk';
import {
  Button,
  Checkbox,
  Form,
  Input,
  InputNumber,
  Select,
  Space,
  theme,
} from 'antd';
import { useRef } from 'react';
import styles from './Designer.less';
import { useDesignText } from './design-messages';
import {
  type DesignState,
  type Row,
  inUse,
  newField,
  reorder,
  replace,
} from './design-schema';

const fieldTypes = [
  ['text', MenuOutlined],
  ['textarea', AlignLeftOutlined],
  ['number', NumberOutlined],
  ['date', CalendarOutlined],
  ['select', UnorderedListOutlined],
  ['boolean', CheckCircleOutlined],
] as const;

export function MoveButtons({
  name,
  testId,
  index,
  count,
  move,
  remove,
}: {
  name: string;
  testId: string;
  index: number;
  count: number;
  move?: (to: number) => void;
  remove: () => void;
}) {
  const t = useDesignText();
  return (
    <Space size={2}>
      {move && (
        <>
          <Button
            type="text"
            aria-label={`${t('up')} ${name}`}
            data-testid={`studio-${testId}-up-${index}`}
            disabled={!index}
            icon={<ArrowUpOutlined />}
            onClick={() => move(index - 1)}
          />
          <Button
            type="text"
            aria-label={`${t('down')} ${name}`}
            data-testid={`studio-${testId}-down-${index}`}
            disabled={index === count - 1}
            icon={<ArrowDownOutlined />}
            onClick={() => move(index + 1)}
          />
        </>
      )}
      <Button
        type="text"
        danger
        aria-label={`${t('remove')} ${name}`}
        data-testid={`studio-delete-${testId}-${index}`}
        icon={<DeleteOutlined />}
        onClick={remove}
      />
    </Space>
  );
}

export type EditorProps = {
  draft: DesignState;
  change: (patch: Partial<DesignState>) => void;
  uid: () => string;
};

export function DesignerFields({
  draft,
  change,
  uid,
  index,
  select,
  notify,
}: EditorProps & {
  index: number;
  select: (value: number) => void;
  notify: (value: string) => void;
}) {
  const t = useDesignText();
  const { token } = theme.useToken();
  const { fields } = draft;
  const current = fields[index];
  const dragging = useRef<number | null>(null);
  const selected = current?.uid;
  function move(from: number, to: number) {
    const next = reorder(fields, from, to);
    change({ fields: next });
    select(next.findIndex((f) => f.uid === selected));
  }
  function add(kind: StudioField['kind']) {
    change({ fields: [...fields, newField(draft, kind, uid())] });
    select(fields.length);
  }
  function remove(i: number) {
    if (inUse(draft, fields[i].uid)) {
      notify(t('reference'));
      return;
    }
    const next = fields.filter((_, n) => i !== n);
    change({ fields: next });
    select(
      i === index
        ? Math.max(0, Math.min(i, next.length - 1))
        : next.findIndex((f) => f.uid === selected),
    );
  }
  function setField(next: Row<StudioField>) {
    change({ fields: replace(fields, index, next) });
  }
  function update(patch: Partial<StudioField>) {
    setField({ ...current, ...patch });
  }
  function changeKind(kind: StudioField['kind']) {
    if (inUse(draft, current.uid)) {
      notify(t('reference'));
      return;
    }
    const { min: _, max: _max, options: _options, ...rest } = current;
    setField({ ...rest, kind, ...(kind === 'select' ? { options: [] } : {}) });
  }
  return (
    <>
      <div className={styles.palette}>
        <b>{t('fieldTitle')}</b>
        {fieldTypes.map(([kind, Icon]) => (
          <Button
            key={kind}
            data-testid={`studio-add-${kind}`}
            icon={<Icon />}
            disabled={fields.length >= 60}
            onClick={() => add(kind)}
          >
            {t(kind)}
          </Button>
        ))}
      </div>
      {current ? (
        <div className={styles.columns}>
          <div className={styles.fieldList}>
            <p className={styles.hint}>{t('fieldHelp')}</p>
            <ol>
              {fields.map((field, i) => {
                const Icon =
                  fieldTypes.find(([kind]) => kind === field.kind)?.[1] ??
                  MenuOutlined;
                const active = index === i;
                const label = field.label.trim() || field.key || t(field.kind);
                return (
                  <li
                    key={field.uid}
                    className={styles.item}
                    style={{
                      borderColor: active
                        ? token.colorPrimary
                        : token.colorBorderSecondary,
                      background: active
                        ? token.controlItemBgActive
                        : token.colorBgContainer,
                    }}
                    data-testid={`studio-field-row-${i}`}
                    draggable
                    onDragStart={(e) => {
                      dragging.current = i;
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', field.key);
                    }}
                    onDragEnd={() => {
                      dragging.current = null;
                    }}
                    onDragOver={(e) => {
                      if (dragging.current !== null) e.preventDefault();
                    }}
                    onDrop={(e) => {
                      if (dragging.current === null) return;
                      e.preventDefault();
                      move(dragging.current, i);
                      dragging.current = null;
                    }}
                  >
                    <HolderOutlined className={styles.handle} />
                    <button
                      type="button"
                      aria-pressed={active}
                      className={styles.choose}
                      data-testid={`studio-select-field-${i}`}
                      onClick={() => select(i)}
                    >
                      <Icon style={{ color: token.colorPrimary }} />
                      <span className={styles.caption}>
                        <strong>{label}</strong>
                        <small>
                          {[
                            t(field.kind),
                            field.key,
                            field.required ? t('required') : null,
                            field.unique ? t('unique') : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </small>
                      </span>
                    </button>
                    <MoveButtons
                      name={label}
                      testId="field"
                      index={i}
                      count={fields.length}
                      move={(to) => move(i, to)}
                      remove={() => remove(i)}
                    />
                  </li>
                );
              })}
            </ol>
          </div>
          <div
            className={styles.inspector}
            style={{ borderColor: token.colorBorderSecondary }}
          >
            <b>{t('settings')}</b>
            <Form layout="vertical" component={false}>
              <Form.Item label={t('fieldLabel')} required>
                <Input
                  data-testid="studio-field-label"
                  aria-label={t('fieldLabel')}
                  value={current.label}
                  maxLength={80}
                  onChange={(e) => update({ label: e.target.value })}
                />
              </Form.Item>
              <Form.Item label={t('fieldKey')} extra={t('codeHelp')} required>
                <Input
                  data-testid="studio-field-key"
                  aria-label={t('fieldKey')}
                  value={current.key}
                  maxLength={48}
                  onChange={(e) => update({ key: e.target.value })}
                />
              </Form.Item>
              <Form.Item label={t('fieldKind')}>
                <Select
                  aria-label={t('fieldKind')}
                  data-testid="studio-field-kind"
                  value={current.kind}
                  onChange={changeKind}
                  options={fieldTypes.map(([kind]) => ({
                    value: kind,
                    label: t(kind),
                  }))}
                />
              </Form.Item>
              {current.kind === 'select' && (
                <Form.Item label={t('options')} required>
                  <Input.TextArea
                    data-testid="studio-field-options"
                    aria-label={t('options')}
                    autoSize={{ minRows: 3, maxRows: 7 }}
                    value={current.options?.join('\n') ?? ''}
                    onChange={(e) =>
                      update({ options: e.target.value.split('\n') })
                    }
                  />
                </Form.Item>
              )}
              {current.kind === 'number' && (
                <div className={styles.pair}>
                  {(['min', 'max'] as const).map((attr) => (
                    <Form.Item key={attr} label={t(attr)}>
                      <InputNumber
                        key={current.uid}
                        data-testid={`studio-field-${attr}`}
                        aria-label={t(attr)}
                        value={current[attr] ?? null}
                        onChange={(n) => update({ [attr]: n ?? undefined })}
                        style={{ width: '100%' }}
                      />
                    </Form.Item>
                  ))}
                </div>
              )}
            </Form>
            <Space wrap>
              <Checkbox
                data-testid="studio-field-required"
                checked={!!current.required}
                onChange={(e) => update({ required: e.target.checked })}
              >
                {t('required')}
              </Checkbox>
              <Checkbox
                data-testid="studio-field-unique"
                checked={!!current.unique}
                onChange={(e) => update({ unique: e.target.checked })}
              >
                {t('unique')}
              </Checkbox>
            </Space>
            <p className={styles.hint}>{t('editWarning')}</p>
          </div>
        </div>
      ) : (
        <div className={styles.empty}>{t('missingFields')}</div>
      )}
    </>
  );
}
