import PDFDocument from 'pdfkit';

type Doc = InstanceType<typeof PDFDocument>;
export type Col = { title: string; width: number; align?: 'left' | 'right' };

/** Bordered, striped table. Long text wraps, the header repeats on new pages, and an optional totals row closes it. */
export function drawTable(doc: Doc, cols: Col[], rows: string[][], opts: { total?: string[] } = {}) {
  const x0 = doc.page.margins.left;
  const width = cols.reduce((t, c) => t + c.width, 0);
  const bottom = () => doc.page.height - doc.page.margins.bottom;
  const heightOf = (cells: string[], font: string) => {
    doc.font(font).fontSize(9);
    return Math.max(18, ...cells.map((s, i) => doc.heightOfString(String(s ?? ''), { width: cols[i].width - 10 }) + 9));
  };
  const paint = (cells: string[], h: number, font: string, fill: string | null, ink: string) => {
    const y = doc.y;
    if (fill) doc.save().rect(x0, y, width, h).fill(fill).restore();
    let x = x0;
    cells.forEach((s, i) => {
      const c = cols[i];
      doc.save().lineWidth(0.5).rect(x, y, c.width, h).stroke('#c5d0dc').restore();
      doc.font(font).fontSize(9).fillColor(ink)
        .text(String(s ?? ''), x + 5, y + 5, { width: c.width - 10, height: h - 6, align: c.align ?? 'left', ellipsis: true });
      x += c.width;
    });
    doc.x = x0; doc.y = y + h;
  };
  const titles = cols.map((c) => c.title);
  const head = () => paint(titles, heightOf(titles, 'Helvetica-Bold'), 'Helvetica-Bold', '#2f5597', '#ffffff');
  const room = (h: number) => doc.y + h <= bottom();

  if (!room(heightOf(titles, 'Helvetica-Bold') + 20)) doc.addPage();
  head();
  const add = (cells: string[], font: string, fill: string | null) => {
    const h = Math.min(heightOf(cells, font), 200);
    if (!room(h)) { doc.addPage(); head(); }
    paint(cells, h, font, fill, '#14324A');
  };
  rows.forEach((r, i) => add(r, 'Helvetica', i % 2 ? '#f2f5f9' : null));
  if (opts.total) add(opts.total, 'Helvetica-Bold', '#e3e9f3');
  doc.font('Helvetica').fontSize(10).fillColor('#14324A');
  doc.moveDown(0.6);
}