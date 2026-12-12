import type { StudioDefinition, StudioValues } from '@opencore/contracts';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { exportSheet, importSheet, summarize } from './studio-sheets';

const def: StudioDefinition = {
  code: 'device_list',
  name: '设备清单',
  fields: [
    { key: 'sn', label: '编号', kind: 'text', required: true, unique: true },
    { key: 'cost', label: '金额', kind: 'number' },
    { key: 'date', label: '日期', kind: 'date' },
    { key: 'active', label: '在用', kind: 'boolean' },
    { key: 'state', label: '状态', kind: 'select', options: ['在用', '维护'] },
    { key: 'notes', label: '备注', kind: 'textarea' },
  ],
  steps: [],
  reports: [],
  dependencies: [],
  readRoles: [],
  writeRoles: [],
  scope: 'all',
};

const asset: StudioValues = {
  sn: '00025',
  cost: 12.25,
  date: '2024-02-29',
  active: false,
  state: '维护',
  notes: 'A & B < 12\n换行',
};
const dumped = (rows: StudioValues[] = []) =>
  exportSheet(def, rows, 'xlsx').contentBase64;
const sheet = 'xl/worksheets/sheet1.xml';
function modify(
  xml: Record<string, (old: string) => string>,
  rows: StudioValues[] = [asset],
) {
  const files = unzipSync(Buffer.from(dumped(rows), 'base64'));
  for (const [path, patch] of Object.entries(xml))
    files[path] = strToU8(patch(files[path] ? strFromU8(files[path]) : ''));
  return Buffer.from(zipSync(files)).toString('base64');
}

describe('Studio sheets', () => {
  it('preserves the source row number without exposing the contents of a failed row', () => {
    const privateRow = { sn: 'internal-serial', notes: 'private note' };
    const file = modify(
      { [sheet]: (s) => s.replace(/r="([A-F]?)2"/g, 'r="$17"') },
      [privateRow],
    );
    const response = importSheet(def, file, [privateRow]);
    expect(response.rows).toEqual([]);
    expect(response.result.preview).toEqual([]);
    expect(response.result.errors[0].row).toBe(7);
    expect(JSON.stringify(response)).not.toMatch(
      /internal-serial|private note/,
    );
  });
  it('bounds repeated shared strings when a small workbook would expand into oversized records', () => {
    const fields = Array.from({ length: 5 }, (_, i) => ({
      key: 'notes_' + i,
      label: '备注' + i,
      kind: 'textarea' as const,
    }));
    const wide = { ...def, fields };
    const file = exportSheet(wide, [], 'xlsx');
    const parts = unzipSync(Buffer.from(file.contentBase64, 'base64'));
    parts['xl/sharedStrings.xml'] = strToU8(
      '<sst><si><t>' + 'x'.repeat(4900) + '</t></si></sst>',
    );
    const values =
      '<row>' + '<c t="s"><v>0</v></c>'.repeat(fields.length) + '</row>';
    parts[sheet] = strToU8(
      strFromU8(parts[sheet]).replace(
        '</sheetData>',
        values.repeat(400) + '</sheetData>',
      ),
    );
    const result = Buffer.from(zipSync(parts)).toString('base64');
    expect(() => importSheet(wide, result, [])).toThrow(/8 MiB/);
  });
  it('rejects oversized exports before constructing the result', () => {
    const entries = Array.from({ length: 3500 }, () => ({
      notes: 'x'.repeat(5000),
    }));
    expect(() => exportSheet(def, entries, 'csv')).toThrow(/16 MiB/);
    const fields = Array.from({ length: 60 }, (_, i) => ({
      key: 'col_' + i,
      label: '字段' + i,
      kind: 'text' as const,
    }));
    expect(() => exportSheet({ ...def, fields }, entries, 'xlsx')).toThrow(
      /200,000/,
    );
  });
  it('provides an empty template without examples, and round trips typed multilingual records', () => {
    const template = exportSheet(def, [], 'xlsx');
    expect(template.fileName).toBe('device_list.xlsx');
    const xml = strFromU8(
      unzipSync(Buffer.from(template.contentBase64, 'base64'))[sheet],
    );
    expect(xml).toContain('编号');
    expect(xml).not.toContain('<row r="2"');
    expect(
      importSheet(def, template.contentBase64, []).result.errors[0].row,
    ).toBe(1);
    const rows = [
      asset,
      { sn: '=1+2', active: true, cost: 0, notes: 'hello, "world"' },
      { sn: '1001', state: '在用' },
    ];
    expect(importSheet(def, dumped(rows), [])).toEqual({
      rows,
      result: { valid: 3, errors: [], preview: rows, inserted: 0 },
    });
  });
  it('matches headings even if reordered, preserving sparse cells and shared rich text', () => {
    const swapped = { ...def, fields: [...def.fields].reverse() };
    const b64 = modify({
      'xl/sharedStrings.xml': () =>
        '<sst><si><r><t>00</t></r><r><t>025</t></r></si></sst>',
      [sheet]: (s) =>
        s
          .replace(
            '<c r="A2" t="inlineStr"><is><t>00025</t></is></c>',
            '<c r="A2" t="s"><v>0</v></c>',
          )
          .replace(/<c r="B2".*?<\/c>/, ''),
    });
    const rest = { ...asset };
    delete rest.cost;
    expect(importSheet(swapped, b64, []).rows).toEqual([rest]);
  });
  it.each([
    ['1', '1900-01-01'],
    ['61', '1900-03-01'],
    ['45351', '2024-02-29'],
  ])('converts Excel day %s to %s in UTC', (day, iso) => {
    const b64 = modify({
      [sheet]: (s) =>
        s.replace(/<c r="C2".*?<\/c>/, '<c r="C2"><v>' + day + '</v></c>'),
    });
    expect(importSheet(def, b64, []).rows[0].date).toEqual(iso);
  });
  it('supports 1904-date books and rejects Excel’s nonexistent 1900-02-29', () => {
    const replace = (s: string) =>
      s.replace(/<c r="C2".*?<\/c>/, '<c r="C2"><v>60</v></c>');
    const old = modify({ [sheet]: replace });
    expect(importSheet(def, old, []).result.errors[0].row).toBe(2);
    const modern = modify({
      [sheet]: replace,
      'xl/workbook.xml': (s) =>
        s.replace('<sheets>', '<workbookPr date1904="1"/><sheets>'),
    });
    expect(importSheet(def, modern, []).rows[0].date).toBe('1904-03-01');
  });
  it('rejects duplicate or stale headings and keeps row numbers for duplicate and invalid values', () => {
    const mismatch = modify({ [sheet]: (s) => s.replace('编号', '金额') });
    expect(importSheet(def, mismatch, []).result.errors[0].row).toBe(1);
    const rows: StudioValues[] = [
      { sn: 'ok', cost: '12.25', active: '否' },
      { sn: 'ok' },
      { sn: 'taken' },
      { sn: 'bad', cost: '12x' },
      { sn: 'bad', state: 'other' },
      { sn: 'bad', date: '2025-02-29' },
      { sn: 'bad', active: 'maybe' },
      { notes: 'missing sn' },
      { sn: 'last', active: 'TRUE' },
    ];
    const r = importSheet(def, dumped(rows), [{ sn: 'taken' }]);
    expect(r.rows).toEqual([
      { sn: 'ok', cost: 12.25, active: false },
      { sn: 'last', active: true },
    ]);
    expect(r.result.errors.map((e) => e.row)).toEqual([3, 4, 5, 6, 7, 8, 9]);
    expect(r.result.inserted).toBe(0);
    expect(r.result.errors[0].message).toMatch(/[\u4e00-\u9fff]/);
  });
  it('retains all valid rows but limits the preview and rejects a 501st row instead of truncating', () => {
    const rows = Array.from({ length: 500 }, (_, i) => ({ sn: String(i) }));
    const r = importSheet(def, dumped(rows), []);
    expect(r.result.preview).toEqual(rows.slice(0, 10));
    expect(r.rows).toEqual(rows);
    expect(() =>
      importSheet(def, dumped([...rows, { sn: 'extra' }]), []),
    ).toThrow(/500/);
  });
  it.each([
    'bogus',
    Buffer.from('not a workbook').toString('base64'),
    Buffer.alloc(1024 * 1024 + 1).toString('base64'),
  ])('rejects a malformed or oversized input %#', (data) => {
    expect(() => importSheet(def, data, [])).toThrow();
  });
  it.each([
    [
      sheet,
      '<worksheet><sheetData><row><c><f>1+1</f></c></row></sheetData></worksheet>',
    ],
    [sheet, '<!DOCTYPE worksheet><worksheet/>'],
    ['xl/vbaProject.bin', 'vba'],
    ['xl/worksheets/sheet2.xml', '<worksheet/>'],
    [
      'xl/worksheets/_rels/sheet1.xml.rels',
      '<Relationships><Relationship Id="rId2" TargetMode="External" Target="https://example.invalid"/></Relationships>',
    ],
  ])(
    'rejects unexpected active content or more than one sheet %#',
    (file, body) => {
      expect(() =>
        importSheet(def, modify({ [file]: () => body }), []),
      ).toThrow();
    },
  );
  it('bounds uncompressed data before extracting workbook parts', () => {
    const content = modify({
      'xl/sharedStrings.xml': () =>
        '<sst>' + ' '.repeat(8 * 1024 * 1024) + '</sst>',
    });
    expect(() => importSheet(def, content, [])).toThrow();
  });
  it('escapes CSV quotes and spreadsheet commands in headings and values without changing negative numbers', () => {
    const csv = exportSheet(
      {
        ...def,
        fields: [{ key: 'name', label: '=1+2', kind: 'text' }, def.fields[1]],
      },
      [
        { name: ' @SUM(1)', cost: -2 },
        { name: '"a",b\nc' },
        { name: '-bad' },
        { name: '+bad' },
        { name: '\t1' },
      ],
      'csv',
    );
    expect(csv.fileName).toBe('device_list.csv');
    const text = Buffer.from(csv.contentBase64, 'base64').toString('utf8');
    expect(text).toContain('"\'=1+2"');
    expect(text).toContain('"\' @SUM(1)","-2"');
    expect(text).toContain('"""a"",b\nc"');
    expect(text).toContain('"\'-bad"');
    expect(text).toContain('"\'+bad"');
    expect(text).toContain('"\'\t1"');
  });
  it('groups by a chosen field including missing data, sums decimals and handles count-only requests', () => {
    const rows: StudioValues[] = [
      { state: '维护', cost: 0.1 },
      { state: '维护', cost: 0.2 },
      { state: '在用', cost: -0.1 },
      {},
    ];
    expect(
      summarize(def, rows, {
        name: '费用',
        groupBy: 'state',
        sumField: 'cost',
      }),
    ).toEqual({
      groups: [
        { label: '维护', count: 2, sum: 0.3 },
        { label: '在用', count: 1, sum: -0.1 },
        { label: '', count: 1, sum: 0 },
      ],
      count: 4,
      sum: 0.2,
    });
    expect(
      summarize(def, [{ active: false }], { name: '在用', groupBy: 'active' }),
    ).toEqual({ groups: [{ label: 'false', count: 1 }], count: 1 });
    expect(
      summarize(def, [], { name: '费用', groupBy: 'state', sumField: 'cost' }),
    ).toEqual({ groups: [], count: 0, sum: 0 });
    expect(() =>
      summarize(def, [], { name: '错误', groupBy: 'unknown' }),
    ).toThrow();
    expect(() =>
      summarize(def, [], { name: '错误', groupBy: 'state', sumField: 'notes' }),
    ).toThrow();
  });
});
