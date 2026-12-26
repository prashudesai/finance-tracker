import { findHeader } from '../../domain/statement/columns';

/**
 * Reads an Excel statement on the device, without a spreadsheet library: an .xlsx file is a zip
 * of XML, and the browser can unpack and parse both. Only the first sheet with a table is used,
 * as text cells ready for `readStatement`.
 */

/** The older binary .xls format, which the browser has no way to read. */
export class OldExcelError extends Error {
  constructor() {
    super('This is an older Excel file. Open it and save as .xlsx or CSV, then choose that.');
  }
}

/** Unpacked parts larger than this aren't a statement, and could fill a phone's memory. */
const MAX_PART = 60 * 1024 * 1024;

const startsWith = (data: ArrayBuffer, bytes: number[]) => {
  const head = new Uint8Array(data, 0, Math.min(bytes.length, data.byteLength));
  return bytes.every((byte, index) => head[index] === byte);
};

export const isZip = (data: ArrayBuffer) => startsWith(data, [0x50, 0x4b, 0x03, 0x04]);

/** The files inside a zip, from the directory at its end, each unpacked when asked for. */
function zipParts(data: ArrayBuffer) {
  const view = new DataView(data);
  let end = data.byteLength - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error('Not a complete zip file.');
  const parts = new Map<string, () => Promise<string>>();
  let at = view.getUint32(end + 16, true);
  for (let count = view.getUint16(end + 10, true); count > 0; count--) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error('The zip file is damaged.');
    const method = view.getUint16(at + 10, true);
    const packed = view.getUint32(at + 20, true);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(data, at + 46, nameLength));
    parts.set(name.replace(/^\//, ''), async () => {
      if (size > MAX_PART) throw new Error('The sheet is too large.');
      const start =
        local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const bytes = new Uint8Array(data, start, packed);
      if (method === 0) return new TextDecoder().decode(bytes);
      if (method !== 8) throw new Error('The zip file is packed in a way that can’t be read.');
      const body = new Response(bytes).body;
      if (!body) throw new Error('This browser can’t unpack Excel files.');
      return new Response(body.pipeThrough(new DecompressionStream('deflate-raw'))).text();
    });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return parts;
}

const parseXml = (text: string) => new DOMParser().parseFromString(text, 'application/xml');
const all = (node: Document | Element, tag: string) => [...node.getElementsByTagNameNS('*', tag)];

/** Column letters as an index: A is 0, Z is 25, AA is 26. */
const columnIndex = (reference: string) =>
  [...reference.replace(/[^A-Z]/gi, '').toUpperCase()].reduce(
    (total, letter) => total * 26 + letter.charCodeAt(0) - 64,
    0,
  ) - 1;

/** Number formats that show a date. 14 to 22 are Excel's own. */
function dateStyles(styles: Document) {
  const custom = new Map(
    all(styles, 'numFmt').map((row) => [
      Number(row.getAttribute('numFmtId')),
      // Quoted words, colours and escapes aren't part of the pattern.
      (row.getAttribute('formatCode') ?? '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, ''),
    ]),
  );
  const formats = all(styles, 'cellXfs')[0];
  return (formats ? all(formats, 'xf') : []).map((row) => {
    const format = Number(row.getAttribute('numFmtId'));
    return (format >= 14 && format <= 22) || /[dy]/i.test(custom.get(format) ?? '');
  });
}

/** Excel counts days from 1900, or from 1904 in some files made on a Mac. */
const serialDate = (serial: number, from1904: boolean) =>
  new Date((Math.floor(serial) - (from1904 ? 24107 : 25569)) * 86_400_000)
    .toISOString()
    .slice(0, 10);

function rowsOf(sheet: Document, shared: string[], dates: boolean[], from1904: boolean) {
  return all(sheet, 'row').map((row) => {
    const cells: string[] = [];
    for (const cell of all(row, 'c')) {
      const reference = cell.getAttribute('r');
      const index = reference ? columnIndex(reference) : cells.length;
      const type = cell.getAttribute('t');
      const raw = all(cell, 'v')[0]?.textContent ?? '';
      let text = raw;
      if (type === 's') text = shared[Number(raw)] ?? '';
      else if (type === 'inlineStr') {
        text = all(cell, 't')
          .map((part) => part.textContent)
          .join('');
      } else if ((type === null || type === 'n') && raw !== '') {
        const number = Number(raw);
        // Cells hold values such as 1234.5600000000001, and tiny ones as 1E-05.
        if (dates[Number(cell.getAttribute('s') ?? -1)] && number > 0) {
          text = serialDate(number, from1904);
        } else if (Number.isFinite(number) && !Number.isInteger(number)) {
          text = String(Math.round(number * 100) / 100);
        }
      }
      while (cells.length < index) cells.push('');
      cells[index] = text.trim();
    }
    return cells;
  });
}

export async function sheetRows(data: ArrayBuffer): Promise<string[][]> {
  const parts = zipParts(data);
  const read = async (name: string) => {
    const part = parts.get(name);
    return part ? parseXml(await part()) : null;
  };
  const sheets = [...parts.keys()]
    .filter((name) => /^xl\/worksheets\/[^/]+\.xml$/.test(name))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  if (sheets.length === 0) throw new Error('There is no sheet in this file.');
  const [strings, styles, workbook] = [
    await read('xl/sharedStrings.xml'),
    await read('xl/styles.xml'),
    await read('xl/workbook.xml'),
  ];
  // A shared string can be in several pieces, each styled its own way.
  const shared = strings
    ? all(strings, 'si').map((item) =>
        all(item, 't')
          .filter((part) => part.parentElement?.localName !== 'rPh')
          .map((part) => part.textContent)
          .join(''),
      )
    : [];
  const dates = styles ? dateStyles(styles) : [];
  const flag = workbook ? all(workbook, 'workbookPr')[0]?.getAttribute('date1904') : null;
  const from1904 = flag === '1' || flag === 'true';
  let first: string[][] | null = null;
  for (const name of sheets) {
    const sheet = await read(name);
    if (!sheet) continue;
    const rows = rowsOf(sheet, shared, dates, from1904);
    if (findHeader(rows)) return rows;
    first ??= rows;
  }
  return first ?? [];
}

/**
 * Rows from a file named .xls that is really a web page, as many banks' downloads are. Null
 * when it isn't one, so it's read as text instead.
 */
export function tableRows(data: ArrayBuffer, text: string): string[][] | null {
  if (startsWith(data, [0xd0, 0xcf, 0x11, 0xe0])) throw new OldExcelError();
  if (!/^\s*(<|\ufeff<)/.test(text) || !/<table/i.test(text)) return null;
  // Parsed as an inert document: nothing in it runs or loads.
  const page = new DOMParser().parseFromString(text, 'text/html');
  return [...page.querySelectorAll('tr')]
    .filter((row) => !row.querySelector('tr'))
    .map((row) =>
      [...row.querySelectorAll('td, th')].flatMap((cell) => [
        (cell.textContent ?? '').replace(/\s+/g, ' ').trim(),
        // A cell across several columns keeps the ones after it in place.
        ...Array<string>(
          Math.min(50, Math.max(0, (Number(cell.getAttribute('colspan')) || 1) - 1)),
        ).fill(''),
      ]),
    );
}
