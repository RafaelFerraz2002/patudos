import { HttpStatus } from '@nestjs/common';
import { ALERT_ERROR_CODES } from '@patudos/shared';
import { flushBackgroundJobs } from '../common/after-response.js';
import { AppError } from '../common/errors/app-error.js';
import { QrService } from './qr.service.js';

const OWNER_ID = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const ANIMAL_ID = '0b6f0a4e-1d5d-4d7f-9f1a-2c3b4d5e6f70';
const ALERT_ID = '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d';
const SCAN_ID = '5d6e7f80-9a1b-4c2d-8e3f-4a5b6c7d8e9f';
const POINT = { lat: 41.1579, lng: -8.6291 };

/**
 * The race between reading the ACTIVE alert and creating the HAVE_IT sighting on it (the
 * alert is resolved or deleted in between) can't be timed from an e2e test, so the service
 * runs here against stubs.
 */
function setup(sightingResult: AppError | Error | { id: string }) {
  const qrScanUpdate = vi.fn();
  const prisma = {
    animal: {
      findFirst: vi.fn(async () => ({
        id: ANIMAL_ID,
        ownerId: OWNER_ID,
        name: 'Bolinhas',
      })),
    },
    lostAlert: { findFirst: vi.fn(async () => ({ id: ALERT_ID })) },
    qrScan: { update: qrScanUpdate },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({ qrScan: { create: vi.fn(async () => ({ id: SCAN_ID })) } }),
    ),
  };
  const sightings = {
    create:
      sightingResult instanceof Error
        ? vi.fn().mockRejectedValue(sightingResult)
        : vi
            .fn()
            .mockResolvedValue({ sighting: sightingResult, created: true }),
  };
  const notifications = { notifyUser: vi.fn(async () => undefined) };
  const geo = { setLocation: vi.fn(async () => undefined) };
  const alertsGeo = { readLastSeen: vi.fn(async () => new Map()) };
  const blocks = { isBlockedEitherWay: vi.fn(async () => false) };
  const users = { publicSelect: {} };
  const config = {
    get: (key: string) =>
      key === 'WEB_BASE_URL' ? 'http://localhost:3001' : 'test-ip-hash-secret',
  };
  const service = new QrService(
    prisma as never,
    {} as never,
    users as never,
    {} as never,
    alertsGeo as never,
    sightings as never,
    notifications as never,
    blocks as never,
    geo as never,
    {} as never,
    config as never,
  );
  return { service, sightings, notifications, qrScanUpdate };
}

const alertError = (code: string, status: HttpStatus) =>
  new AppError(code, status, 'alert gone');

describe('QrService.found — alert gone before the sighting', () => {
  it.each([
    [ALERT_ERROR_CODES.ALERT_NOT_ACTIVE, HttpStatus.UNPROCESSABLE_ENTITY],
    [ALERT_ERROR_CODES.ALERT_NOT_FOUND, HttpStatus.NOT_FOUND],
  ])(
    '%s: stores the scan without a sighting and still notifies the owner',
    async (code, status) => {
      const { service, sightings, notifications, qrScanUpdate } = setup(
        alertError(code, status),
      );

      const res = await service.found(
        'tk1',
        { message: 'Está comigo', contactPhone: null, location: POINT },
        null,
        '203.0.113.7',
      );
      await flushBackgroundJobs();

      expect(res).toEqual({ id: SCAN_ID });
      expect(sightings.create).toHaveBeenCalledWith(
        ALERT_ID,
        null,
        expect.objectContaining({ location: POINT }),
        expect.objectContaining({ kind: 'HAVE_IT', skipNotify: true }),
      );
      expect(qrScanUpdate).not.toHaveBeenCalled();
      expect(notifications.notifyUser).toHaveBeenCalledWith(
        OWNER_ID,
        'QR_SCAN',
        {
          animalId: ANIMAL_ID,
          scanId: SCAN_ID,
          animalName: 'Bolinhas',
          hasContact: false,
        },
      );
    },
  );

  it('any other error still fails the request', async () => {
    const { service } = setup(new Error('db down'));
    await expect(
      service.found(
        'tk1',
        { message: 'Está comigo no café', contactPhone: null, location: POINT },
        null,
        '203.0.113.7',
      ),
    ).rejects.toThrow('db down');
  });
});

describe('QrService.found — animal with an ACTIVE alert', () => {
  it('the QR_SCAN push carries the alert and its HAVE_IT sighting (the tap opens that find)', async () => {
    const SIGHTING_ID = '9e8d7c6b-5a4f-4e3d-8c2b-1a0f9e8d7c6b';
    const { service, notifications, qrScanUpdate } = setup({ id: SIGHTING_ID });

    await service.found(
      'tk1',
      { message: 'Está comigo', contactPhone: '912 345 678', location: POINT },
      null,
      '203.0.113.7',
    );
    await flushBackgroundJobs();

    expect(qrScanUpdate).toHaveBeenCalledWith({
      where: { id: SCAN_ID },
      data: { sightingId: SIGHTING_ID },
    });
    expect(notifications.notifyUser).toHaveBeenCalledWith(OWNER_ID, 'QR_SCAN', {
      animalId: ANIMAL_ID,
      scanId: SCAN_ID,
      animalName: 'Bolinhas',
      hasContact: true,
      alertId: ALERT_ID,
      sightingId: SIGHTING_ID,
    });
  });
});
