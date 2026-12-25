import type {
  StudioDefinition,
  StudioField,
  StudioFile,
  StudioImport,
  StudioReport,
  StudioResult,
  StudioValue,
  StudioValues,
} from '@opencore/contracts';
import { createOpenCoreXlsxWorkbookBase64 } from '@opencore/system';
import { Prisma } from '@prisma/client';
import { XMLParser } from 'fast-xml-parser';
import { unzipSync } from 'fflate';
import {
  createUniqueCheck,
  parseReport,
  parseValues,
  StudioRuleError,
} from './studio-rules';

const maxFileBytes = 1024 * 1024;
const maxExpandedBytes = 8 * maxFileBytes;
const maxExportBytes = 16 * maxFileBytes;
const maxExportCells = 200_000;
const maxRows = 500;
const sheetPath = 'xl/worksheets/sheet1.xml';
type Element = Record<string, unknown>;

function invalid(): never {
  throw new StudioRuleError(
    'Use a single-sheet XLSX file with plain values only.',
    '请使用仅含数据的单工作表 XLSX 文件。',
  );
}

function tooLarge(): never {
  throw new StudioRuleError(
    'Use an XLSX up to 1 MiB, 8 MiB expanded and 500 data rows.',
    '请使用 1 MiB 以内的 XLSX，解压后最多 8 MiB，数据最多 500 行。',
  );
}

function element(input: unknown): Element {
  if (input === '') return {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) invalid();
  return input as Element;
}

function list(input: unknown): Element[] {
  if (input === undefined) return [];
  return (Array.isArray(input) ? input : [input]).map(element);
}

function text(input: unknown): string {
  if (input === undefined) return '';
  if (typeof input === 'string') return input;
  const value = element(input)['#text'];
  return typeof value === 'string' ? value : invalid();
}

function richText(input: unknown): string {
  const node = element(input);
  if (node.t !== undefined) return text(node.t);
  return list(node.r)
    .map((run) => text(run.t))
    .join('');
}

// Never extract user-provided filenames on disk. The unzip filter runs before
// fflate allocates each output buffer. Both stored and deflated entries count.
function workbookParts(content: string): Map<string, string> {
  if (typeof content !== 'string') invalid();
  if (content.length > 4 * Math.ceil(maxFileBytes / 3)) tooLarge();
  const bytes = Buffer.from(content, 'base64');
  if (bytes.length > maxFileBytes) tooLarge();
  if (
    bytes.length < 22 ||
    bytes.toString('base64') !== content ||
    bytes.readUInt32LE(0) !== 0x04034b50
  )
    invalid();
  let budget = maxExpandedBytes;
  const sizes = new Map<string, number>();
  const files = unzipSync(bytes, {
    filter({ name, size, originalSize, compression }) {
      budget -= originalSize;
      if (sizes.size >= 80 || budget < 0) tooLarge();
      if (
        sizes.has(name) ||
        size > bytes.length ||
        (compression === 0 && size !== originalSize) ||
        ![0, 8].includes(compression)
      )
        invalid();
      if (name.endsWith('/') && !size) return false;
      if (
        !/^[A-Za-z0-9._[\]/-]+\.(xml|rels)$/.test(name) ||
        name.includes('..') ||
        /(?:externalLinks|vbaProject|activeX|embeddings|connections|queryTables|macrosheets|oleObjects)/i.test(
          name,
        ) ||
        (/^xl\/worksheets\/[^/]+\.xml$/i.test(name) && name !== sheetPath)
      )
        invalid();
      sizes.set(name, originalSize);
      return true;
    },
  });
  const parts = new Map<string, string>();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let openingTags = 0;
  for (const [name, size] of sizes) {
    if (files[name]?.length !== size) invalid();
    const xml = decoder.decode(files[name]);
    if (
      xml.includes('\0') ||
      (name === '[Content_Types].xml' &&
        /macroEnabled|vbaProject/i.test(xml)) ||
      /<!|<(?:[\w.-]+:)?(?:f|formula\d*|script|hyperlinks?|externalReferences?|oleObjects?|controls?)\b/i.test(
        xml,
      )
    )
      invalid();
    const tags = /<(?=[a-z_])/gi;
    while (tags.test(xml)) {
      if (++openingTags > 150000) tooLarge();
    }
    if (name.endsWith('.rels')) {
      const relations = element(parseXml(xml).Relationships);
      for (const rel of list(relations.Relationship)) {
        const target = text(rel['@_Target']);
        if (
          !target ||
          /^(?:[a-z]+:|\/\/)|\\/i.test(target) ||
          (rel['@_TargetMode'] !== undefined &&
            rel['@_TargetMode'] !== 'Internal')
        )
          invalid();
      }
    }
    parts.set(name, xml);
  }
  return parts;
}

const xmlOptions = {
  ignoreAttributes: false,
  removeNSPrefix: true,
  parseAttributeValue: false,
  parseTagValue: false,
  htmlEntities: true,
  trimValues: false,
  ignoreDeclaration: true,
  maxNestedTags: 32,
};

function parseXml(xml: string | undefined): Element {
  if (!xml) invalid();
  return element(new XMLParser(xmlOptions).parse(xml, true));
}

function readWorkbook(content: string) {
  try {
    const parts = workbookParts(content);
    if (
      !parts
        .get('[Content_Types].xml')
        ?.includes(
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml',
        )
    )
      invalid();
    const workbook = element(parseXml(parts.get('xl/workbook.xml')).workbook);
    const sheet = element(element(workbook.sheets).sheet);
    const relationships = element(
      parseXml(parts.get('xl/_rels/workbook.xml.rels')).Relationships,
    );
    const target = list(relationships.Relationship).find(
      (r) => r['@_Id'] === sheet['@_id'],
    )?.['@_Target'];
    if (target !== 'worksheets/sheet1.xml' && target !== '/' + sheetPath)
      invalid();
    const date1904 = element(workbook.workbookPr ?? '')['@_date1904'];
    const worksheet = element(parseXml(parts.get(sheetPath)).worksheet);
    const rows = list(element(worksheet.sheetData).row);
    if (rows.length > maxRows + 1) tooLarge();
    const sharedXml = parts.get('xl/sharedStrings.xml');
    const shared = sharedXml
      ? list(element(parseXml(sharedXml).sst).si).map(richText)
      : [];
    return { rows, shared, epoch1904: date1904 === '1' || date1904 === 'true' };
  } catch (error) {
    if (error instanceof StudioRuleError) throw error;
    invalid();
  }
}

function cellText(cell: Element, shared: string[]): string {
  switch (cell['@_t']) {
    case 'inlineStr':
      return richText(cell.is ?? '');
    case 's': {
      const index = text(cell.v);
      if (!/^\d+$/.test(index) || shared[Number(index)] === undefined)
        invalid();
      return shared[Number(index)];
    }
    case 'd':
    case 'b':
    case 'n':
    case undefined:
      return text(cell.v);
    default:
      return invalid();
  }
}

function readRow(
  row: Element,
  rowNumber: number,
  shared: string[],
  fieldCount: number,
) {
  const values = new Map<number, { type: unknown; text: string }>();
  let index = 0;
  for (const cell of list(row.c)) {
    const ref = cell['@_r'];
    if (ref !== undefined) {
      const match = /^([A-Z]{1,3})([1-9]\d{0,6})$/.exec(text(ref));
      if (!match || Number(match[2]) !== rowNumber) invalid();
      index = 0;
      for (const char of match[1]) index = index * 26 + char.charCodeAt(0) - 64;
      index--;
    }
    const value = cellText(cell, shared);
    if (value.length > 5000 || index >= fieldCount) {
      if (value !== '')
        throw new StudioRuleError(
          'Cell too long or outside template columns.',
          '单元格内容过长或存在模板外的数据。',
        );
    } else {
      if (values.has(index)) invalid();
      values.set(index, { type: cell['@_t'], text: value });
    }
    index++;
  }
  return values;
}

function excelDate(serial: number, epoch1904: boolean): string {
  // Excel's 1900 calendar includes a fictitious leap day. Never normalize it
  // silently to a real date. Fractions contain a time and are not date-only.
  if (
    !Number.isInteger(serial) ||
    serial < Number(!epoch1904) ||
    serial > 2958465 ||
    (!epoch1904 && serial === 60)
  ) {
    throw new StudioRuleError(
      'Invalid Excel date. Use YYYY-MM-DD.',
      'Excel 日期无效，请使用 YYYY-MM-DD。',
    );
  }
  const start = epoch1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 31);
  const date = new Date(
    start + (serial - Number(!epoch1904 && serial > 60)) * 86400000,
  );
  if (date.getUTCFullYear() > 9999) invalid();
  return date.toISOString().slice(0, 10);
}

function converted(
  field: StudioField,
  cell: { type: unknown; text: string },
  epoch1904: boolean,
): StudioValue {
  const raw = cell.text.trim();
  switch (field.kind) {
    case 'number':
      if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw)) {
        throw new StudioRuleError(
          field.label + ' must be a valid number.',
          field.label + '必须是有效数字。',
        );
      }
      return Number(raw);
    case 'boolean':
      if (/^(true|1|是)$/i.test(raw)) return true;
      if (/^(false|0|否)$/i.test(raw)) return false;
      throw new StudioRuleError(
        field.label + ' must be true or false.',
        '字段「' + field.label + '」请填写是或否。',
      );
    case 'date':
      if (
        (cell.type === undefined || cell.type === 'n') &&
        /^\d+(?:\.\d+)?$/.test(raw)
      )
        return excelDate(Number(raw), epoch1904);
      return cell.type === 'd' ? raw.replace(/T00:00:00(?:\.0+)?Z?$/, '') : raw;
    default:
      return cell.text;
  }
}

export function importSheet(
  def: StudioDefinition,
  contentBase64: string,
  existing: StudioValues[] | ReturnType<typeof createUniqueCheck>,
  validate?: (values: StudioValues) => void,
): { rows: StudioValues[]; result: StudioImport } {
  const workbook = readWorkbook(contentBase64);
  const rows: StudioValues[] = [];
  const result: StudioImport = {
    valid: 0,
    errors: [],
    preview: [],
    inserted: 0,
  };
  const unique =
    typeof existing === 'function'
      ? existing
      : createUniqueCheck(def, existing);
  const columns: StudioField[] = [];
  let previous = 0;
  // A shared string is stored only once in the archive but may be copied into
  // thousands of records. Also bound the actual contents of accepted rows.
  let remainingBytes = maxExpandedBytes;
  for (const source of workbook.rows) {
    const row = Number(source['@_r'] ?? previous + 1);
    if (!Number.isInteger(row) || row <= previous || row > 1048576) invalid();
    previous = row;
    try {
      const cells = readRow(source, row, workbook.shared, def.fields.length);
      if (!columns.length) {
        const byLabel = new Map(def.fields.map((f) => [f.label, f]));
        for (let i = 0; i < def.fields.length; i++) {
          const label = cells.get(i)?.text.trim() ?? '';
          const field = byLabel.get(label);
          if (row !== 1 || !field)
            throw new StudioRuleError(
              'Headers must match the current template.',
              '首行表头必须与当前模板一致，且不能重复。',
            );
          columns.push(field);
          byLabel.delete(label);
        }
        continue;
      }
      const input: StudioValues = {};
      for (const [i, cell] of cells) {
        if (cell.text.trim())
          input[columns[i].key] = converted(
            columns[i],
            cell,
            workbook.epoch1904,
          );
      }
      if (!Object.keys(input).length) continue;
      const values = parseValues(def, input);
      validate?.(values);
      unique(values);
      for (const value of Object.values(values)) {
        remainingBytes -= Buffer.byteLength(String(value));
      }
      rows.push(values);
    } catch (error) {
      if (!(error instanceof StudioRuleError)) throw error;
      result.errors.push({ row, message: error.zh + ' / ' + error.message });
      if (columns.length !== def.fields.length) break;
    }
    if (remainingBytes < 0) tooLarge();
  }
  if (!rows.length && !result.errors.length)
    result.errors.push({
      row: 1,
      message: '请在表头下填写数据。 / Add data below the headings.',
    });
  result.valid = rows.length;
  result.preview = rows.slice(0, 10);
  return { rows, result };
}

function csvCell(value: StudioValue) {
  const protect =
    typeof value === 'string' &&
    (/^\s*[=+\-@＝＋－＠]/.test(value) || /^[\t\r\n]/.test(value));
  return '"' + (protect ? "'" : '') + String(value).replace(/"/g, '""') + '"';
}

export function exportSheet(
  def: StudioDefinition,
  rows: StudioValues[],
  format: 'xlsx' | 'csv',
): StudioFile {
  if (format !== 'xlsx' && format !== 'csv')
    throw new StudioRuleError('Use XLSX or CSV.', '请选择 XLSX 或 CSV 格式。');
  if (rows.length * def.fields.length > maxExportCells) {
    throw new StudioRuleError(
      'Filter the export to at most 200,000 data cells.',
      '单次最多导出 20 万个数据单元格，请缩小筛选范围。',
    );
  }
  const table: StudioValue[][] = [def.fields.map((f) => f.label)];
  let remainingBytes = maxExportBytes;
  for (const row of rows) {
    const values = def.fields.map((f) => row[f.key] ?? '');
    for (const value of values)
      remainingBytes -= Buffer.byteLength(String(value));
    if (remainingBytes < 0) {
      throw new StudioRuleError(
        'Filter the export to at most 16 MiB of data.',
        '导出数据最多 16 MiB，请缩小筛选范围。',
      );
    }
    table.push(values);
  }
  const fileName = def.code + '.' + format;
  const contentBase64 =
    format === 'xlsx'
      ? createOpenCoreXlsxWorkbookBase64({
          worksheetRows: table,
          sheetName: 'Data',
          generatedAt: new Date().toISOString(),
        })
      : Buffer.from(
          '\ufeff' +
            table.map((row) => row.map(csvCell).join(',')).join('\r\n'),
          'utf8',
        ).toString('base64');
  return { fileName, contentBase64 };
}

export function summarize(
  def: StudioDefinition,
  rows: StudioValues[],
  input: StudioReport,
): StudioResult {
  const { groupBy, sumField } = parseReport(def, input);
  const groups = new Map<string, { count: number; sum: Prisma.Decimal }>();
  let total = new Prisma.Decimal(0);
  for (const row of rows) {
    const label = String(row[groupBy] ?? '');
    const group = groups.get(label) ?? { count: 0, sum: new Prisma.Decimal(0) };
    group.count++;
    if (sumField) {
      const amount = row[sumField] ?? 0;
      if (typeof amount !== 'number' || !Number.isFinite(amount))
        throw new StudioRuleError(
          'Invalid amount in record.',
          '记录金额无效。',
        );
      group.sum = group.sum.plus(amount);
      total = total.plus(amount);
    }
    groups.set(label, group);
  }
  return {
    groups: [...groups].map(([label, { count, sum }]) =>
      sumField ? { label, count, sum: sum.toNumber() } : { label, count },
    ),
    count: rows.length,
    ...(sumField ? { sum: total.toNumber() } : {}),
  };
}
