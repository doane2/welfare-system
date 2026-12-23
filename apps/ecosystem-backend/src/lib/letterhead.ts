import fs from 'fs';
import path from 'path';
import type { RequestHandler } from 'express';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const FILE = ['../assets/letterhead.pdf'].map((p) => path.join(__dirname, p)).concat(path.join(process.cwd(), 'src/assets/letterhead.pdf'));

/** Set on res.locals by a route: watermark (letters and certificates), qr (PNG) and its caption. */
export type Paper = { watermark?: boolean; qr?: Buffer; qrCaption?: string };

const FOOTER = 'Seventh-Day Adventist Church Crater';
const POWERED = 'Powered and Maintained by Doane BrightPath Digital';
const WHITE = rgb(1, 1, 1);
const BLUE = rgb(0.18, 0.33, 0.59);
const DIM = rgb(0.62, 0.65, 0.7);

/** Places every page inside the church letterhead and dates it with the day of download. */
export async function onLetterhead(input: Buffer, opts: Paper = {}): Promise<Buffer> {
  const file = FILE.find((f) => fs.existsSync(f));
  if (!file) throw new Error('letterhead.pdf is missing');
  const out = await PDFDocument.create();
  const [paper] = await out.embedPdf(fs.readFileSync(file), [0]);
  const font = await out.embedFont(StandardFonts.Helvetica);
  const qr = opts.qr ? await out.embedPng(opts.qr) : null;
  const date = new Date().toLocaleDateString('en-GB', { timeZone: 'Africa/Nairobi', day: 'numeric', month: 'long', year: 'numeric' });
  const sources = (await PDFDocument.load(input)).getPages();
  const W = paper.width, H = paper.height;
  const left = 63;
  const right = W * 0.838 - 20; // just before the blue bar
  const middle = W * 0.481;     // centre of the printed footer
  for (const [index, source] of sources.entries()) {
    const { width, height } = source.getSize();
    const body = await out.embedPage(source, { left: 30, bottom: 30, right: width - 30, top: height - 30 });
    const page = out.addPage([W, H]);
    page.drawPage(paper);
    // Hide the large two-line footer printed on the letterhead, and the watermark on reports.
    page.drawRectangle({ x: W * 0.27, y: 0, width: W * 0.42, height: 58, color: WHITE });
    if (!opts.watermark) page.drawRectangle({ x: W * 0.14, y: H * 0.42, width: W * 0.32, height: H * 0.2, color: WHITE });
    page.drawLine({ start: { x: left, y: H - 108 }, end: { x: right, y: H - 108 }, thickness: 0.75, color: BLUE });
    page.drawText(date, { x: left, y: H - 126, size: 10, font, color: rgb(0.1, 0.1, 0.1) });
    // The content area: below the date, left of the blue bar.
    const box = { x: 36, y: 66, w: 448, h: H - 66 - 134 };
    const k = Math.min(box.w / body.width, box.h / body.height);
    page.drawPage(body, { x: box.x + (box.w - body.width * k) / 2, y: box.y + box.h - body.height * k, xScale: k, yScale: k });
    // Bottom row: credit on the left, QR on the right (last page), footer centred underneath.
    page.drawText(POWERED, { x: left, y: 44, size: 7, font, color: DIM });
    if (qr && index === sources.length - 1) {
      const size = 70;
      page.drawImage(qr, { x: right - size, y: 54, width: size, height: size });
      const caption = opts.qrCaption ?? 'Scan to verify';
      page.drawText(caption, { x: right - size / 2 - font.widthOfTextAtSize(caption, 7) / 2, y: 44, size: 7, font, color: DIM });
    }
    const number = `Page ${index + 1} | ${sources.length}`;
    page.drawText(number, { x: middle - font.widthOfTextAtSize(number, 8) / 2, y: 33, size: 8, font, color: DIM });
    page.drawText(FOOTER, { x: middle - font.widthOfTextAtSize(FOOTER, 9) / 2, y: 20, size: 9, font, color: DIM });
  }
  return Buffer.from(await out.save());
}

/** Catches every PDF the API generates (PDFKit). Files that people uploaded are sent untouched. */
export const letterhead: RequestHandler = (_req, res, next) => {
  const write = res.write.bind(res) as any, end = res.end.bind(res) as any;
  const chunks: Buffer[] = [];
  const isPdf = () => !res.headersSent && String(res.getHeader('Content-Type') ?? '').includes('application/pdf');
  const keep = (c: any, enc: any) => { if (c && typeof c !== 'function') chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c, typeof enc === 'string' ? (enc as BufferEncoding) : undefined)); };
  const done = (a: any[]) => a.find((x) => typeof x === 'function');
  res.write = ((...a: any[]) => {
    if (!isPdf()) return write(...a);
    keep(a[0], a[1]); done(a)?.();
    return true;
  }) as typeof res.write;
  res.end = ((...a: any[]) => {
    if (!isPdf()) return end(...a);
    keep(a[0], a[1]);
    const original = Buffer.concat(chunks);
    const send = (body: Buffer) => { res.setHeader('Content-Length', body.length); end(body, done(a)); };
    if (res.locals.raw || !original.includes('PDFKit')) send(original);
    else onLetterhead(original, res.locals as Paper).then(send).catch((e) => { console.error('[letterhead]', e.message); send(original); });
    return res;
  }) as typeof res.end;
  next();
};