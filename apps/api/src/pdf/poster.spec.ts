import QRCode from 'qrcode';
import sharp from 'sharp';
import { type AlertRow } from '../alerts/alert.mapper.js';
import { type StorageService } from '../storage/storage.service.js';
import {
  formatPosterDate,
  formatPosterReward,
  PosterService,
} from './poster.service.js';

const SHARE_URL = 'http://localhost:3001/a/bolinhas-abc123';
const created = new Date('2026-09-20T10:00:00.000Z');

function alertRow(overrides: Partial<AlertRow> = {}): AlertRow {
  return {
    id: '33333333-3333-4333-8333-333333333333',
    publicSlug: 'bolinhas-abc123',
    status: 'ACTIVE',
    lastSeenAt: new Date('2026-09-20T08:30:00.000Z'),
    description:
      'Fugiu no Parque da Cidade. Tem uma coleira vermelha e é muito meiga.',
    rewardCents: 5000,
    createdAt: created,
    animal: {
      id: '44444444-4444-4444-8444-444444444444',
      name: 'Bolinhas',
      species: 'DOG',
      breed: { id: 1, species: 'DOG', namePt: 'Rafeiro', nameEn: 'Mixed' },
      sex: 'FEMALE',
      size: 'SMALL',
      colors: ['BLACK', 'WHITE'],
      distinctiveMarks: 'Mancha no peito',
      publicSlug: 'bolinhas-xyz789',
    },
    photos: [
      {
        position: 0,
        photo: {
          id: '55555555-5555-4555-8555-555555555555',
          status: 'READY',
          variants: {
            thumb: { key: 'p/thumb.webp', width: 320, height: 240 },
            medium: { key: 'p/medium.webp', width: 1080, height: 810 },
            large: { key: 'p/large.webp', width: 2048, height: 1536 },
          },
        },
      },
    ],
    owner: { id: 'o', displayName: 'Ana', createdAt: created },
    _count: { sightings: 0, matches: 0 },
    ...overrides,
  } as unknown as AlertRow;
}

async function webp(): Promise<Buffer> {
  return sharp({
    create: { width: 800, height: 600, channels: 3, background: '#c2410c' },
  })
    .webp()
    .toBuffer();
}

function stubStorage(
  getObject: (bucket: string, key: string) => Promise<Buffer>,
) {
  return { getObject: vi.fn(getObject) } as unknown as StorageService & {
    getObject: ReturnType<typeof vi.fn>;
  };
}

describe('PosterService', () => {
  afterEach(() => vi.restoreAllMocks());

  it('renders an A4 PDF with the WebP photo converted and the QR of the share URL', async () => {
    const qr = vi.spyOn(QRCode, 'toBuffer');
    const service = new PosterService(stubStorage(async () => webp()));
    const pdf = await service.render(
      alertRow(),
      await webp(),
      SHARE_URL,
      'pt-PT',
    );
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.length).toBeGreaterThan(5_000);
    // qrcode adds defaults to the options object it receives, hence objectContaining.
    expect(qr).toHaveBeenCalledWith(
      SHARE_URL,
      expect.objectContaining({ width: 440, margin: 1 }),
    );
    // One page only.
    expect(pdf.toString('latin1').match(/\/Type \/Page\b/g)).toHaveLength(1);
  });

  it('renders without a photo, a description or a reward, in English', async () => {
    const service = new PosterService(stubStorage(async () => webp()));
    const withPhoto = await service.render(
      alertRow(),
      await webp(),
      SHARE_URL,
      'en',
    );
    const bare = await service.render(
      alertRow({ description: null, rewardCents: null, photos: [] }),
      null,
      SHARE_URL,
      'en',
    );
    expect(bare.subarray(0, 5).toString()).toBe('%PDF-');
    expect(bare.length).toBeGreaterThan(5_000);
    expect(bare.length).toBeLessThan(withPhoto.length);
  });

  it('keeps a very long description on a single page', async () => {
    const service = new PosterService(stubStorage(async () => webp()));
    const pdf = await service.render(
      alertRow({ description: 'Muito longa. '.repeat(200) }),
      await webp(),
      SHARE_URL,
      'pt-PT',
    );
    expect(pdf.toString('latin1').match(/\/Type \/Page\b/g)).toHaveLength(1);
  });

  it('forAlert fetches the first photo’s large variant from the public bucket', async () => {
    const storage = stubStorage(async () => webp());
    const service = new PosterService(storage);
    const pdf = await service.forAlert(alertRow(), SHARE_URL, 'pt-PT');
    expect(storage.getObject).toHaveBeenCalledWith('public', 'p/large.webp');
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('forAlert still renders when the photo cannot be read', async () => {
    const storage = stubStorage(async () => {
      throw new Error('NoSuchKey');
    });
    const service = new PosterService(storage);
    const pdf = await service.forAlert(alertRow(), SHARE_URL, 'pt-PT');
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  });
});

describe('formatPosterDate', () => {
  it('formats dd/MM/yyyy HH:mm in Europe/Lisbon', () => {
    // 08:30 UTC in September = 09:30 in Lisbon (WEST).
    expect(formatPosterDate(new Date('2026-09-20T08:30:00.000Z'))).toBe(
      '20/09/2026 09:30',
    );
    // Winter: Lisbon = UTC.
    expect(formatPosterDate(new Date('2026-01-05T23:05:00.000Z'))).toBe(
      '05/01/2026 23:05',
    );
  });
});

describe('formatPosterReward', () => {
  /** Intl separates with (narrow) no-break spaces; compare with plain ones. */
  const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');

  it('uses a decimal comma and a trailing euro sign in pt-PT', () => {
    expect(plain(formatPosterReward(5000, 'pt-PT'))).toBe('50,00 €');
    expect(plain(formatPosterReward(5050, 'pt-PT'))).toBe('50,50 €');
    expect(plain(formatPosterReward(150_000, 'pt-PT'))).toBe('1500,00 €');
    expect(plain(formatPosterReward(1_500_000, 'pt-PT'))).toBe('15 000,00 €');
  });

  it('uses the British format in English', () => {
    expect(formatPosterReward(5000, 'en')).toBe('€50.00');
  });

  it('only uses characters the standard PDF fonts can draw (no narrow no-break space)', () => {
    expect(formatPosterReward(1_500_000, 'pt-PT')).not.toMatch(/\u202f/);
  });
});
