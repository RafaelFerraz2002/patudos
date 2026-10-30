import { Injectable, Logger } from '@nestjs/common';
import { en, ptPT } from '@patudos/shared/i18n';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import sharp from 'sharp';
import { type AlertRow } from '../alerts/alert.mapper.js';
import { parseStoredVariants } from '../media/photo.mapper.js';
import { StorageService } from '../storage/storage.service.js';

export type PosterLocale = 'pt-PT' | 'en';

const dictionaries = { 'pt-PT': ptPT, en } as const;

/** Users' `locale` column is free text; anything but English falls back to pt-PT. */
export function toPosterLocale(
  locale: string | null | undefined,
): PosterLocale {
  return locale === 'en' ? 'en' : 'pt-PT';
}

/** `dd/MM/yyyy HH:mm` in Europe/Lisbon, whatever the server time zone. */
export function formatPosterDate(date: Date): string {
  const parts = new Intl.DateTimeFormat('pt-PT', {
    timeZone: 'Europe/Lisbon',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';
  return `${get('day')}/${get('month')}/${get('year')} ${get('hour')}:${get('minute')}`;
}

const rewardFormats = {
  'pt-PT': new Intl.NumberFormat('pt-PT', {
    style: 'currency',
    currency: 'EUR',
  }),
  en: new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'EUR' }),
} as const;

/**
 * Reward as the poster's readers write money: "50,00 €" in pt-PT, "€50.00" in English. The
 * standard PDF fonts (WinAnsi) have no narrow no-break space, so it becomes a plain one.
 */
export function formatPosterReward(
  cents: number,
  locale: PosterLocale,
): string {
  return rewardFormats[locale].format(cents / 100).replace(/\u202f/g, '\u00a0');
}

// A4 portrait in points, 36 pt margins.
const PAGE = { width: 595.28, height: 841.89, margin: 36 };
const CONTENT_W = PAGE.width - PAGE.margin * 2;
const RED = '#b91c1c';
const INK = '#111827';
const MUTED = '#4b5563';
const PHOTO_MAX = 380;
const QR_SIZE = 110; // points; the PNG is 440 px, crisp when printed
const DESCRIPTION_MAX_LINES = 6;
const FOOTER_H = 14;

/**
 * "DESAPARECIDO" poster (A4, one page): red band, name, photo, details, last seen, description,
 * reward, QR to the public page + URL, footer. Built with pdfkit (no headless browser);
 * photos are stored as WebP, which pdfkit cannot read, so they are converted to JPEG first.
 */
@Injectable()
export class PosterService {
  private readonly logger = new Logger(PosterService.name);

  constructor(private readonly storage: StorageService) {}

  /** Renders the poster with the alert's first photo (large variant), if it can be read. */
  async forAlert(
    alert: AlertRow,
    shareUrl: string,
    locale: PosterLocale,
  ): Promise<Buffer> {
    return this.render(alert, await this.firstPhoto(alert), shareUrl, locale);
  }

  async render(
    alert: AlertRow,
    photoBuffer: Buffer | null,
    shareUrl: string,
    locale: PosterLocale,
  ): Promise<Buffer> {
    const t = dictionaries[locale];
    const [qr, photo] = await Promise.all([
      QRCode.toBuffer(shareUrl, { width: 440, margin: 1 }),
      photoBuffer
        ? sharp(photoBuffer).rotate().jpeg({ quality: 85 }).toBuffer()
        : Promise.resolve(null),
    ]);

    const doc = new PDFDocument({
      size: 'A4',
      margin: PAGE.margin,
      info: { Title: `${t.poster.missing} — ${alert.animal.name}` },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    const done = new Promise<Buffer>((resolve, reject) => {
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
    });

    const left = PAGE.margin;
    let y = PAGE.margin;

    // Red band.
    doc.rect(left, y, CONTENT_W, 64).fill(RED);
    doc
      .fillColor('#ffffff')
      .font('Helvetica-Bold')
      .fontSize(40)
      .text(t.poster.missing, left, y + 13, {
        width: CONTENT_W,
        align: 'center',
        lineBreak: false,
      });
    y += 76;

    // Name.
    doc
      .fillColor(INK)
      .font('Helvetica-Bold')
      .fontSize(40)
      .text(alert.animal.name, left, y, {
        width: CONTENT_W,
        align: 'center',
        height: 48,
        ellipsis: true,
      });
    y += 54;

    // Bottom block (QR + texts + footer) is anchored to the page bottom.
    const bottomTop = PAGE.height - PAGE.margin - FOOTER_H - 8 - QR_SIZE;

    // Text under the photo, measured first so the photo takes what is left.
    const details = this.detailsLine(alert, locale);
    const lastSeen = `${t.poster.lastSeen}: ${formatPosterDate(alert.lastSeenAt)}`;
    const reward =
      alert.rewardCents !== null && alert.rewardCents > 0
        ? `${t.poster.reward}: ${formatPosterReward(alert.rewardCents, locale)}`
        : null;
    doc.font('Helvetica').fontSize(12);
    const lineH = doc.currentLineHeight(true) + 2;
    const descH = alert.description
      ? Math.min(
          doc.heightOfString(alert.description, { width: CONTENT_W }),
          lineH * DESCRIPTION_MAX_LINES,
        )
      : 0;
    doc.font('Helvetica-Bold').fontSize(14);
    const detailsH =
      doc.heightOfString(details, { width: CONTENT_W, lineGap: 2 }) +
      doc.heightOfString(lastSeen, { width: CONTENT_W }) +
      (reward ? doc.heightOfString(reward, { width: CONTENT_W }) + 4 : 0);
    const textH = detailsH + (descH ? descH + 6 : 0) + 12;

    // Photo (optional), centred.
    if (photo) {
      const box = Math.max(
        0,
        Math.min(PHOTO_MAX, bottomTop - 12 - textH - y - 8),
      );
      if (box >= 80) {
        doc.image(photo, left + (CONTENT_W - box) / 2, y, {
          fit: [box, box],
          align: 'center',
          valign: 'center',
        });
        y += box + 10;
      }
    }

    // Details.
    doc
      .fillColor(INK)
      .font('Helvetica-Bold')
      .fontSize(14)
      .text(details, left, y, {
        width: CONTENT_W,
        align: 'center',
        lineGap: 2,
      });
    y = doc.y;
    doc
      .font('Helvetica')
      .fontSize(14)
      .text(lastSeen, left, y, { width: CONTENT_W, align: 'center' });
    y = doc.y + 6;
    if (alert.description) {
      doc
        .fillColor(MUTED)
        .font('Helvetica')
        .fontSize(12)
        .text(alert.description, left, y, {
          width: CONTENT_W,
          align: 'center',
          height: descH,
          ellipsis: true,
        });
      y = Math.min(doc.y, y + descH) + 6;
    }
    if (reward) {
      doc
        .fillColor(RED)
        .font('Helvetica-Bold')
        .fontSize(14)
        .text(reward, left, y, { width: CONTENT_W, align: 'center' });
    }

    // QR + call to action.
    doc.image(qr, left, bottomTop, { width: QR_SIZE, height: QR_SIZE });
    const textX = left + QR_SIZE + 16;
    const textW = CONTENT_W - QR_SIZE - 16;
    doc
      .fillColor(INK)
      .font('Helvetica-Bold')
      .fontSize(13)
      .text(t.poster.scan, textX, bottomTop + 6, { width: textW });
    doc
      .moveDown(0.3)
      .font('Courier')
      .fontSize(10)
      .text(shareUrl, { width: textW });
    doc
      .moveDown(0.5)
      .font('Helvetica')
      .fontSize(11)
      .fillColor(MUTED)
      .text(t.poster.contact, { width: textW });

    // Footer. It sits inside the bottom margin, which would otherwise make pdfkit add a page.
    doc.page.margins.bottom = 0;
    doc
      .fillColor(MUTED)
      .font('Helvetica')
      .fontSize(9)
      .text(t.poster.footer, left, PAGE.height - PAGE.margin - FOOTER_H + 4, {
        width: CONTENT_W,
        align: 'center',
        lineBreak: false,
      });

    doc.end();
    return done;
  }

  /** "Cão · Rafeiro · Pequeno · Preto, Branco" in the poster's language. */
  private detailsLine(alert: AlertRow, locale: PosterLocale): string {
    const labels = dictionaries[locale].animals;
    const { animal } = alert;
    const breed = animal.breed
      ? locale === 'en'
        ? animal.breed.nameEn
        : animal.breed.namePt
      : null;
    return [
      labels.species[animal.species],
      breed,
      labels.size[animal.size],
      animal.colors.map((c) => labels.colors[c]).join(', '),
    ]
      .filter(Boolean)
      .join(' · ');
  }

  private async firstPhoto(alert: AlertRow): Promise<Buffer | null> {
    const first = alert.photos[0]?.photo;
    const variants = first ? parseStoredVariants(first.variants) : null;
    if (!variants) return null;
    try {
      return await this.storage.getObject('public', variants.large.key);
    } catch (err) {
      // A missing object should not stop the owner from printing the poster.
      this.logger.warn(
        `poster ${alert.id}: photo unavailable (${err instanceof Error ? err.message : err})`,
      );
      return null;
    }
  }
}
