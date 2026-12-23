import ExcelJS from 'exceljs';
import { getDocumentProxy } from 'unpdf';
import { HttpError } from '../middleware/errorHandler';

const clean = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');

async function grid(name: string, buf: Buffer, password?: string): Promise<string[][]> {
  if (/\.csv$/i.test(name))
    return buf.toString('utf8').split(/\r?\n/).map((l) => l.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((c) => c.replace(/^"|"$/g, '').trim()));
  const rows: string[][] = [];
  if (/\.xlsx$/i.test(name)) {
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(buf as any);
    book.worksheets[0].eachRow((row) => rows.push(Array.from({ length: book.worksheets[0].columnCount }, (_, i) => {
      const cell = row.getCell(i + 1);
      return cell.value instanceof Date ? cell.value.toISOString().replace('T', ' ').slice(0, 19) : String(cell.text ?? '').trim();
    })));
    return rows;
  }
  if (!/\.pdf$/i.test(name)) throw new HttpError(400, 'Upload an .xlsx, .csv or .pdf file');
  const pdf = await (getDocumentProxy as any)(new Uint8Array(buf), password ? { password } : {}).catch((e: any) => {
    if (e?.name === 'PasswordException') throw new HttpError(400, password ? 'That PDF password is not correct' : 'This PDF is protected. Enter its password');
    throw new HttpError(400, 'Could not read that PDF');
  });
  let columns: number[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const items = ((await (await pdf.getPage(p)).getTextContent()).items as any[]).filter((i) => i.str?.trim());
    const lines = new Map<number, any[]>();
    for (const i of items) {
      const y = Math.round(i.transform[5] / 4);
      lines.set(y, [...(lines.get(y) ?? []), i]);
    }
    for (const [, line] of [...lines].sort((a, b) => b[0] - a[0])) {
      line.sort((a, b) => a.transform[4] - b.transform[4]);
      // the first line with three or more cells is taken as the heading
      if (!columns.length) {
        if (line.length < 3) continue;
        columns = line.map((i) => i.transform[4]);
      }
      const cells = columns.map(() => '');
      for (const i of line) {
        const at = Math.max(0, columns.filter((x) => x <= i.transform[4] + 8).length - 1);
        cells[at] = `${cells[at]} ${i.str}`.trim();
      }
      rows.push(cells);
    }
  }
  return rows;
}

// Finds the heading row, then returns each later row keyed by our field names.
export async function readTable(name: string, buf: Buffer, fields: Record<string, string[]>, needed: string[], password?: string) {
  const rows = await grid(name, buf, password);
  const find = (row: string[]) => Object.fromEntries(Object.entries(fields)
    .map(([key, names]) => [key, row.findIndex((c) => names.includes(clean(c)))]));
  const start = rows.findIndex((r) => needed.every((k) => find(r)[k] >= 0));
  if (start < 0) throw new HttpError(400, `Could not find the columns: ${needed.join(', ')}`);
  const at = find(rows[start]);
  return rows.slice(start + 1).map((r) => Object.fromEntries(Object.keys(fields).map((k) => [k, r[at[k]] ?? ''])) as Record<string, string>);
}