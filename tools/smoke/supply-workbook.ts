import { strict as assert } from 'node:assert';
import { XMLParser } from 'fast-xml-parser';
import { strFromU8, unzipSync } from 'fflate';
import type { SupplyFile } from '@opencore/sdk';

type Cell = { is?: { t?: string }; v?: string; f?: string };
type Row = { c: Cell[] };

// Exercise the workbook returned by the API or saved by Chromium. Filenames
// and ZIP signatures alone cannot detect incorrect amounts or excess columns.
export function readSupplySheet(input: SupplyFile | Buffer): string[][] {
  const archive = unzipSync(
    Buffer.isBuffer(input) ? input : Buffer.from(input.contentBase64, 'base64'),
  );
  const sheet = archive['xl/worksheets/sheet1.xml'];
  assert.ok(sheet);
  const parser = new XMLParser({
    parseTagValue: false,
    trimValues: false,
    isArray: (name) => name === 'row' || name === 'c',
  });
  const content = parser.parse(strFromU8(sheet)) as {
    worksheet: { sheetData: { row: Row[] } };
  };
  const rows = content.worksheet.sheetData.row.map((r) =>
    r.c.map((cell) => {
      assert.equal(cell.f, undefined, 'Supply exports contain data only');
      return cell.is?.t ?? cell.v ?? '';
    }),
  );
  assert.ok(rows.length > 0 && rows[0].length > 0);
  assert.ok(rows.every((r) => r.length === rows[0].length));
  return rows;
}
