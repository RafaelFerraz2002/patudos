import { Injectable } from '@nestjs/common';
import { en, ptPT } from '@patudos/shared/i18n';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { type PosterLocale } from '../pdf/poster.service.js';

const dictionaries = { 'pt-PT': ptPT, en } as const;

const MM = 72 / 25.4;
/** 60 × 90 mm portrait label: fits a collar tag holder or a sheet of stickers. */
const PAGE = { width: 60 * MM, height: 90 * MM, margin: 3 * MM };
const CONTENT_W = PAGE.width - PAGE.margin * 2;
/** 40 mm: comfortably above the ~30 mm a phone camera needs from arm's length. */
const QR_SIZE = 40 * MM;
const INK = '#111827';
const MUTED = '#4b5563';
const ACCENT = '#c2410c';
/** Brand name, not UI copy: the same in every language. */
const BRAND = 'Patudos';

/**
 * The collar QR as an image (PNG) and as a printable 60 × 90 mm tag (PDF, one page): name,
 * "Encontraste-me?", the QR, a line of help, the URL in monospace and the brand footer.
 * Rendered with pdfkit + qrcode like the poster (no headless browser).
 */
@Injectable()
export class QrTagService {
  /** 1024 px PNG with a 2-module quiet zone: sharp at any print size a tag uses. */
  png(url: string): Promise<Buffer> {
    return QRCode.toBuffer(url, { width: 1024, margin: 2 });
  }

  async render(
    animal: { name: string },
    url: string,
    locale: PosterLocale,
  ): Promise<Buffer> {
    const t = dictionaries[locale].qr;
    const qr = await QRCode.toBuffer(url, { width: 480, margin: 1 });

    const doc = new PDFDocument({
      size: [PAGE.width, PAGE.height],
      margin: PAGE.margin,
      info: { Title: `${t.title} — ${animal.name}` },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    const done = new Promise<Buffer>((resolve, reject) => {
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
    });
    // Everything is placed explicitly; without this pdfkit may add a page near the bottom.
    doc.page.margins.bottom = 0;

    const left = PAGE.margin;
    let y = PAGE.margin + 2;

    doc
      .fillColor(INK)
      .font('Helvetica-Bold')
      .fontSize(15)
      .text(animal.name, left, y, {
        width: CONTENT_W,
        align: 'center',
        height: 18,
        lineBreak: false,
        ellipsis: true,
      });
    y += 20;

    doc
      .fillColor(ACCENT)
      .font('Helvetica-Bold')
      .fontSize(11)
      .text(t.tagTitle, left, y, {
        width: CONTENT_W,
        align: 'center',
        lineBreak: false,
      });
    y += 16;

    doc.image(qr, left + (CONTENT_W - QR_SIZE) / 2, y, {
      width: QR_SIZE,
      height: QR_SIZE,
    });
    y += QR_SIZE + 6;

    doc.fillColor(INK).font('Helvetica').fontSize(8).text(t.tagBody, left, y, {
      width: CONTENT_W,
      align: 'center',
      height: 22,
      ellipsis: true,
    });
    y += 22;

    doc.fillColor(INK).font('Courier').fontSize(5.5).text(url, left, y, {
      width: CONTENT_W,
      align: 'center',
      height: 14,
      ellipsis: true,
    });

    doc
      .fillColor(MUTED)
      .font('Helvetica-Bold')
      .fontSize(7)
      .text(BRAND, left, PAGE.height - PAGE.margin - 8, {
        width: CONTENT_W,
        align: 'center',
        lineBreak: false,
      });

    doc.end();
    return done;
  }
}
