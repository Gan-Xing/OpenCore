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

describe('optional month close notes', () => {
  it('keeps an archived workbook byte-identical on later downloads and preserves the actual close time', () => {
    const input = {
      sheetName: 'Travel',
      generatedAt: '2026-01-31T16:00:00.000Z',
      worksheetRows: [['Total'], [8150.6]],
      notes: [['Month', '2026-01']],
    };
    const now = jest.spyOn(Date, 'now');
    try {
      now.mockReturnValue(Date.UTC(2026, 11, 26));
      const original = createOpenCoreXlsxWorkbookBase64(input);
      now.mockReturnValue(Date.UTC(2026, 11, 27));
      const again = createOpenCoreXlsxWorkbookBase64(input);
      expect(again === original).toBe(true);
      const parts = unzipSync(Buffer.from(again, 'base64'));
      expect(strFromU8(parts['docProps/core.xml'])).toContain(
        input.generatedAt,
      );
      expect(
        createOpenCoreXlsxWorkbookBase64({
          ...input,
          generatedAt: '2026-02-28T16:00:00.000Z',
        }) === original,
      ).toBe(false);
    } finally {
      now.mockRestore();
    }
  });

  it('separates original results and criteria, avoids duplicate sheet names and never adds formula cells', () => {
    const build = (notes?: string[][]) =>
      unzipSync(
        Buffer.from(
          createOpenCoreXlsxWorkbookBase64({
            worksheetRows: [['Total'], [1.25]],
            generatedAt: '2026-01-31T00:00:00Z',
            sheetName: '口径 · Criteria',
            notes,
          }),
          'base64',
        ),
      );
    const base = build(),
      book = build([
        ['Filter', 'Value'],
        ['company', '=1+2'],
      ]);
    expect(base['xl/worksheets/sheet2.xml']).toBeUndefined();
    expect(book['xl/worksheets/sheet1.xml']).toEqual(
      base['xl/worksheets/sheet1.xml'],
    );
    expect(strFromU8(book['xl/workbook.xml'])).toContain('口径 · Criteria 2');
    expect(strFromU8(book['xl/_rels/workbook.xml.rels'])).toContain(
      'worksheets/sheet2.xml',
    );
    expect(strFromU8(book['[Content_Types].xml'])).toContain(
      'worksheets/sheet2.xml',
    );
    const notes = strFromU8(book['xl/worksheets/sheet2.xml']);
    expect(notes).toContain('<t>=1+2</t>');
    expect(notes).not.toContain('<f>');
  });
});
