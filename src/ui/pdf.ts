export interface PdfColumn {
  label: string;
  width: number;
  numeric?: boolean;
}

const MARGIN = 10;
const ROW_HEIGHT = 6;
const PAGE_BOTTOM = 196;

/** Amounts without a rupee sign, which the standard PDF fonts can't draw. */
export const pdfAmount = (value: number) =>
  value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Builds a landscape table. jsPDF loads only when someone exports. */
export async function downloadTablePdf(options: {
  title: string;
  subtitle: string;
  columns: PdfColumn[];
  rows: string[][];
  file: string;
}) {
  const { jsPDF } = await import('jspdf');
  const { title, subtitle, columns, rows, file } = options;
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  let y = 0;

  const cell = (text: string, x: number, column: PdfColumn) => {
    const clipped = pdf.splitTextToSize(text, column.width - 2)[0] ?? '';
    if (column.numeric) pdf.text(clipped, x + column.width - 1, y, { align: 'right' });
    else pdf.text(clipped, x + 1, y);
  };

  const header = () => {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(13);
    pdf.text(title, MARGIN, 12);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.text(subtitle, MARGIN, 17);
    const width = columns.reduce((sum, column) => sum + column.width, 0);
    pdf.setFillColor(232, 242, 241);
    pdf.rect(MARGIN, 20, width, 7, 'F');
    pdf.setFont('helvetica', 'bold');
    y = 25;
    let x = MARGIN;
    for (const column of columns) {
      cell(column.label, x, column);
      x += column.width;
    }
    pdf.setFont('helvetica', 'normal');
    y = 32;
  };

  header();
  for (const row of rows) {
    if (y > PAGE_BOTTOM) {
      pdf.addPage();
      header();
    }
    let x = MARGIN;
    columns.forEach((column, index) => {
      cell(row[index] ?? '', x, column);
      x += column.width;
    });
    y += ROW_HEIGHT;
  }

  const pages = pdf.getNumberOfPages();
  pdf.setFontSize(7);
  for (let page = 1; page <= pages; page++) {
    pdf.setPage(page);
    pdf.text(`${page} / ${pages}`, 287, 205, { align: 'right' });
  }
  pdf.save(file);
}

export interface PdfSection {
  title: string;
  /** Said when there are no rows, so a gap on paper is never mistaken for a missing page. */
  empty: string;
  rows: { title: string; detail: string; value: string }[];
}

/** The standard PDF fonts have no rupee sign. */
const printable = (text: string) => text.replace(/₹\s?/g, 'Rs ');

/** Latin letters and the usual punctuation: all the standard PDF fonts can draw. */
const UNPRINTABLE = /[^\n\u0020-\u007e\u00a0-\u00ff–—‘’“”•…]/;

/** Text the PDF would garble, such as a name in Hindi, so it can be said before saving. */
export const unprintable = (sections: PdfSection[], ...others: string[]) =>
  [
    ...others,
    ...sections.flatMap(({ rows }) =>
      rows.flatMap(({ title, detail, value }) => [title, detail, value]),
    ),
  ].filter((text) => UNPRINTABLE.test(printable(text)));

/** Builds a portrait page of headed lists, wrapping long text rather than cutting it. */
export async function downloadSectionsPdf(options: {
  title: string;
  subtitle: string;
  footer: string;
  sections: PdfSection[];
  file: string;
}) {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const left = 16;
  const right = 194;
  const bottom = 278;
  const valueWidth = 46;
  let y = 20;

  const room = (height: number) => {
    if (y + height <= bottom) return;
    pdf.addPage();
    y = 20;
  };
  const lines = (text: string, width: number) =>
    pdf.splitTextToSize(printable(text), width) as string[];

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(18);
  for (const line of lines(options.title, right - left)) {
    pdf.text(line, left, y);
    y += 7.5;
  }
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  pdf.setTextColor(80);
  for (const line of lines(options.subtitle, right - left)) {
    pdf.text(line, left, y);
    y += 4.5;
  }

  for (const { title, rows, empty } of options.sections) {
    y += 6;
    // A heading stays with its first row.
    room(24);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(12);
    pdf.setTextColor(7, 102, 79);
    pdf.text(title, left, y);
    pdf.setDrawColor(7, 102, 79);
    pdf.line(left, y + 2, right, y + 2);
    y += 8;
    if (rows.length === 0) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(10);
      pdf.setTextColor(80);
      pdf.text(empty, left, y);
      y += 5;
    }
    for (const row of rows) {
      const width = right - left - valueWidth - 4;
      pdf.setFontSize(10.5);
      pdf.setFont('helvetica', 'bold');
      const heading = lines(row.title, width);
      const value = lines(row.value, valueWidth);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9.5);
      const detail = row.detail ? lines(row.detail, width) : [];
      const height = Math.max(heading.length * 5 + detail.length * 4.5, value.length * 5);
      room(height);
      const top = y;
      pdf.setTextColor(20);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(10.5);
      heading.forEach((line, index) => pdf.text(line, left, top + index * 5));
      value.forEach((line, index) => pdf.text(line, right, top + index * 5, { align: 'right' }));
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9.5);
      pdf.setTextColor(80);
      detail.forEach((line, index) => pdf.text(line, left, top + heading.length * 5 + index * 4.5));
      y = top + height + 3;
    }
  }

  const pages = pdf.getNumberOfPages();
  pdf.setFontSize(8);
  pdf.setTextColor(80);
  for (let page = 1; page <= pages; page++) {
    pdf.setPage(page);
    pdf.text(printable(options.footer), left, 288);
    pdf.text(`${page} / ${pages}`, right, 288, { align: 'right' });
  }
  pdf.save(options.file);
}
