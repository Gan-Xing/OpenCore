import { strFromU8, unzipSync } from 'fflate';
import { createOpenCoreXlsxWorkbookBase64 } from './export-xlsx';

function write(rows: (string | number | boolean)[][]) {
  const b64 = createOpenCoreXlsxWorkbookBase64({
    worksheetRows: rows,
    generatedAt: '2026-12-12T00:00:00Z',
    sheetName: 'Data',
  });
  const entries = unzipSync(Buffer.from(b64, 'base64'));
  return strFromU8(entries['xl/worksheets/sheet1.xml']);
}

describe('OpenCore XLSX cell typing', () => {
  it('declares the default cell style for third-party readers', () => {
    const data = createOpenCoreXlsxWorkbookBase64({
      worksheetRows: [['Name']],
      generatedAt: '2026-12-12T00:00:00Z',
      sheetName: 'Data',
    });
    const parts = unzipSync(Buffer.from(data, 'base64'));
    expect(strFromU8(parts['xl/styles.xml'])).toContain(
      '<cellStyle name="Normal" xfId="0" builtinId="0"/>',
    );
  });

  it('keeps numeric and boolean cells typed for Excel and identifiers literal', () => {
    const xml = write([
      ['Number', 'Enabled', 'Entry'],
      [-1.25, false, '000000025'],
      [0, true, '=1+2'],
    ]);
    expect(xml).toContain('<c r="A2" t="n"><v>-1.25</v></c>');
    expect(xml).toContain('<c r="B2" t="b"><v>0</v></c>');
    expect(xml).toContain('<c r="B3" t="b"><v>1</v></c>');
    expect(xml).toContain('<t>000000025</t>');
    expect(xml).toContain('<t>=1+2</t>');
    expect(xml).not.toContain('<f>');
  });

  it('protects leading spaces, escapes XML and preserves long numeric identifiers as text', () => {
    const xml = write([[' Label & Name '], [' x<y '], [9007199254740991]]);
    expect(xml).toContain('<t xml:space="preserve"> Label &amp; Name </t>');
    expect(xml).toContain('<t xml:space="preserve"> x&lt;y </t>');
    expect(xml).toContain('<t>9007199254740991</t>');
  });
});
