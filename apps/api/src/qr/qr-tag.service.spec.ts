import QRCode from 'qrcode';
import { QrTagService } from './qr-tag.service.js';

const URL = 'http://localhost:3001/q/abcdefghijklmnopqrst';

const pages = (pdf: Buffer) =>
  pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? [];

describe('QrTagService', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each(['pt-PT', 'en'] as const)(
    'renders a one-page PDF collar tag with the QR of the URL (%s)',
    async (locale) => {
      const qr = vi.spyOn(QRCode, 'toBuffer');
      const pdf = await new QrTagService().render(
        { name: 'Bolinhas' },
        URL,
        locale,
      );
      expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
      expect(pdf.length).toBeGreaterThan(3_000);
      // qrcode adds defaults to the options object it receives, hence objectContaining.
      expect(qr).toHaveBeenCalledWith(URL, expect.objectContaining({}));
      expect(pages(pdf)).toHaveLength(1);
    },
  );

  it('keeps a very long name on a single page', async () => {
    const pdf = await new QrTagService().render(
      { name: 'Senhor Bolinhas Açores da Silva Pereira'.repeat(3) },
      URL,
      'pt-PT',
    );
    expect(pages(pdf)).toHaveLength(1);
  });

  it('png encodes the URL as a 1024 px PNG', async () => {
    const qr = vi.spyOn(QRCode, 'toBuffer');
    const png = await new QrTagService().png(URL);
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    expect(qr).toHaveBeenCalledWith(
      URL,
      expect.objectContaining({ width: 1024, margin: 2 }),
    );
    expect(png.readUInt32BE(16)).toBe(1024);
  });
});
