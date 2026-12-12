import { StudioRuleError, parseValues, type StudioField } from '@opencore/sdk';
import { useIntl } from '@umijs/max';
import { Form, Input, Select } from 'antd';
import { useDesignText } from './design-messages';

function Field({ field }: { field: StudioField }) {
  const t = useDesignText();
  const { label, key, kind, required = false } = field;
  const name = ['values', key];
  const id = `studio-value-${key}`;
  const english = useIntl().locale?.startsWith('en');
  const base = {
    name,
    label,
    required,
    preserve: false,
    rules: [
      {
        async validator(_: unknown, value: unknown) {
          try {
            parseValues({ fields: [field] }, { [key]: value });
          } catch (error) {
            if (error instanceof StudioRuleError)
              throw Error(english ? error.message : error.zh);
            throw error;
          }
        },
      },
    ],
  };
  if (kind === 'select' || kind === 'boolean') {
    const boolean = kind === 'boolean';
    const options = boolean
      ? [
          { value: 'true', label: t('yes') },
          { value: 'false', label: t('no') },
        ]
      : field.options?.map((value) => ({ label: value, value }));
    return (
      <Form.Item
        {...base}
        getValueProps={(value) => ({
          value:
            boolean && typeof value === 'boolean'
              ? String(value)
              : (value ?? undefined),
        })}
        getValueFromEvent={(value) =>
          boolean && value != null ? value === 'true' : value
        }
      >
        <Select
          data-testid={id}
          allowClear
          aria-label={label}
          options={options}
        />
      </Form.Item>
    );
  }
  if (kind === 'number') {
    return (
      <Form.Item
        {...base}
        getValueFromEvent={(e) =>
          e.target.value === '' ? undefined : e.target.valueAsNumber
        }
      >
        <Input data-testid={id} aria-label={label} type="number" step="any" />
      </Form.Item>
    );
  }
  if (kind === 'date') {
    return (
      <Form.Item {...base}>
        <Input data-testid={id} aria-label={label} type="date" />
      </Form.Item>
    );
  }
  const multiline = kind === 'textarea';
  const maxLength = multiline ? 5000 : 500;
  return (
    <Form.Item {...base}>
      {multiline ? (
        <Input.TextArea
          autoSize={{ minRows: 3, maxRows: 8 }}
          data-testid={id}
          aria-label={label}
          maxLength={maxLength}
        />
      ) : (
        <Input data-testid={id} aria-label={label} maxLength={maxLength} />
      )}
    </Form.Item>
  );
}

export function FieldForm({ fields }: { fields: StudioField[] }) {
  return (
    <>
      {fields.map((field) => (
        <Field key={field.key} field={field} />
      ))}
    </>
  );
}
