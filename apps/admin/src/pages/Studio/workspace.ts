import { parseDefinition } from '@opencore/sdk';
import type {
  StudioDefinition,
  StudioField,
  StudioValues,
  StudioQuery,
  StudioRecordStatus,
} from '@opencore/sdk';

export const blankDefinition = (): StudioDefinition => ({
  code: '',
  name: '',
  fields: [],
  steps: [],
  reports: [],
  dependencies: [],
  readRoles: [],
  writeRoles: [],
  scope: 'all',
});

export function readDefinition(source: string): StudioDefinition {
  return parseDefinition(JSON.parse(source.replace(/^\uFEFF/, '')));
}

export function canChange(status: StudioRecordStatus) {
  return status === 'draft' || status === 'rejected' || status === 'returned';
}
export function recordValues(
  fields: StudioField[],
  values: Record<string, unknown> = {},
): StudioValues {
  const result: StudioValues = {};
  for (const { key } of fields) {
    const v = values[key];
    if (typeof v === 'string' && v.trim()) result[key] = v.trim();
    if ((typeof v === 'number' && Number.isFinite(v)) || typeof v === 'boolean')
      result[key] = v;
  }
  return result;
}
export function filterQuery({
  field,
  search,
  status,
  assigned,
  value,
}: StudioQuery): StudioQuery {
  return {
    ...(search?.trim() ? { search: search.trim() } : {}),
    ...(field && value?.trim() ? { field, value: value.trim() } : {}),
    ...(status ? { status } : {}),
    ...(assigned ? { assigned: true } : {}),
  };
}
export function downloadDefinition(d: StudioDefinition) {
  downloadJson(d.code + '.json', JSON.stringify(d, null, 2) + '\n');
}
export function downloadJson(fileName: string, content: string) {
  const blob = new Blob([content], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.download = fileName;
  link.href = url;
  link.click();
  URL.revokeObjectURL(url);
}

export async function readBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string' || !reader.result.includes(',')) {
        reject(Error('Invalid content'));
        return;
      }
      resolve(reader.result.split(',')[1]);
    };
    reader.onerror = () => reject(reader.error);
    reader.onabort = () => reject(Error('Read canceled'));
    reader.readAsDataURL(file);
  });
}
