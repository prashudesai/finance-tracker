import { deflateRawSync } from 'node:zlib';
import { readStatement } from '../../domain/statement';
import { isZip, OldExcelError, sheetRows, tableRows } from './statementSheet';

/** A small zip, each part packed as Excel packs it. Checksums aren't read, so they stay zero. */
function zip(parts: Record<string, string>) {
  const locals: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(parts)) {
    const packed = deflateRawSync(Buffer.from(text));
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(name.length, 26);
    locals.push(local, Buffer.from(name), packed);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(packed.length, 20);
    entry.writeUInt32LE(Buffer.byteLength(text), 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(offset, 42);
    directory.push(entry, Buffer.from(name));
    offset += 30 + name.length + packed.length;
  }
  const middle = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(parts).length, 10);
  end.writeUInt32LE(middle.length, 12);
  end.writeUInt32LE(offset, 16);
  const bytes = Buffer.concat([...locals, middle, end]);
  return new Uint8Array(bytes).buffer;
}

const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
const shared = ['Date', 'Narration', 'Withdrawal', 'Deposit', 'Balance', 'SWIGGY', 'SALARY'];
const statement = zip({
  'xl/workbook.xml': `<workbook ${NS}/>`,
  'xl/sharedStrings.xml': `<sst ${NS}>${shared.map((text) => `<si><t>${text}</t></si>`).join('')}</sst>`,
  'xl/styles.xml': `<styleSheet ${NS}><numFmts><numFmt numFmtId="170" formatCode="dd/mm/yyyy"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="170"/></cellXfs></styleSheet>`,
  'xl/worksheets/sheet1.xml': `<worksheet ${NS}><sheetData>
    <row r="1"><c r="A1" t="inlineStr"><is><t>My Bank</t></is></c></row>
    <row r="2">${['A', 'B', 'C', 'D', 'E'].map((column, index) => `<c r="${column}2" t="s"><v>${index}</v></c>`).join('')}</row>
    <row r="3"><c r="A3" s="1"><v>46327</v></c><c r="B3" t="s"><v>5</v></c><c r="C3"><v>450.10000000000002</v></c><c r="E3"><v>9549.9</v></c></row>
    <row r="4"><c r="A4" s="1"><v>46328</v></c><c r="B4" t="s"><v>6</v></c><c r="D4"><v>1000</v></c><c r="E4"><v>10549.9</v></c></row>
  </sheetData></worksheet>`,
});

test('an Excel statement reads with its dates, amounts and gaps in place', async () => {
  expect(isZip(statement)).toBe(true);
  const rows = await sheetRows(statement);
  expect(rows[2]).toEqual(['2026-11-01', 'SWIGGY', '450.1', '', '9549.9']);
  const parsed = readStatement(rows);
  if ('error' in parsed) throw new Error(parsed.error);
  expect(parsed.lines.map((row) => [row.date, row.amount, row.direction])).toEqual([
    ['2026-11-01', 450.1, 'out'],
    ['2026-11-02', 1000, 'in'],
  ]);
  expect(parsed.balance?.mismatches).toEqual([]);
});

const encode = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;

test('an .xls that is really a web page reads as its table', () => {
  const html =
    '<html><table><tr><th>Date</th><th>Narration</th><th>Amount</th></tr><tr><td>01/11/2026</td><td>A\n B</td><td>5</td></tr></table></html>';
  expect(tableRows(encode(html), html)).toEqual([
    ['Date', 'Narration', 'Amount'],
    ['01/11/2026', 'A B', '5'],
  ]);
  expect(tableRows(encode('Date,Narration'), 'Date,Narration')).toBeNull();
});

test('the older binary format says how to convert it', () => {
  const data = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0]).buffer;
  expect(() => tableRows(data, '')).toThrow(OldExcelError);
});
