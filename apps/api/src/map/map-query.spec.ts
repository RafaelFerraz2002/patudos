import { AppError } from '../common/errors/app-error.js';
import {
  MAP_DEFAULT_SINCE_DAYS,
  MAP_MAX_SPAN_DEG,
  parseBbox,
  parseMapTypes,
  resolveSince,
} from './map-query.js';

/** The AppError `fn` throws (fails the test when it does not throw one). */
function thrown(fn: () => unknown): AppError {
  try {
    fn();
  } catch (err) {
    if (err instanceof AppError) return err;
    throw err;
  }
  throw new Error('expected an AppError');
}

function expectFieldError(fn: () => unknown, field: string) {
  const err = thrown(fn);
  expect(err.getStatus()).toBe(422);
  expect(err.code).toBe('VALIDATION_ERROR');
  expect(err.details).toEqual([
    expect.objectContaining({ field, constraints: expect.any(Array) }),
  ]);
}

describe('parseBbox', () => {
  it('parses "minLng,minLat,maxLng,maxLat"', () => {
    expect(parseBbox('-8.7,41.1,-8.5,41.2')).toEqual({
      minLng: -8.7,
      minLat: 41.1,
      maxLng: -8.5,
      maxLat: 41.2,
    });
  });

  it(`accepts a span of exactly ${MAP_MAX_SPAN_DEG}°`, () => {
    expect(parseBbox('-10,40,-8,42')).toEqual({
      minLng: -10,
      minLat: 40,
      maxLng: -8,
      maxLat: 42,
    });
  });

  it.each([
    ['', 'empty'],
    ['1,2,3', 'three numbers'],
    ['1,2,3,4,5', 'five numbers'],
    ['a,b,c,d', 'not numbers'],
    ['-8.7,41.1,-8.5,', 'missing value'],
    ['1e1,2,3,4', 'exponent notation'],
  ])('rejects a malformed bbox %j (%s)', (raw) => {
    expectFieldError(() => parseBbox(raw), 'bbox');
  });

  it('rejects min >= max on either axis', () => {
    expectFieldError(() => parseBbox('-8.5,41.1,-8.7,41.2'), 'bbox');
    expectFieldError(() => parseBbox('-8.7,41.2,-8.5,41.1'), 'bbox');
    expectFieldError(() => parseBbox('-8.7,41.1,-8.7,41.2'), 'bbox');
  });

  it('rejects out-of-range coordinates', () => {
    expectFieldError(() => parseBbox('-181,41,-180,42'), 'bbox');
    expectFieldError(() => parseBbox('-8,89.5,-7,91'), 'bbox');
  });

  it(`rejects spans larger than ${MAP_MAX_SPAN_DEG}° on either axis`, () => {
    expectFieldError(() => parseBbox('-10.5,40,-8,41'), 'bbox');
    expectFieldError(() => parseBbox('-9,40,-8,42.01'), 'bbox');
  });
});

describe('parseMapTypes', () => {
  it('defaults to every type', () => {
    expect(parseMapTypes(undefined)).toEqual([
      'ALERT',
      'FOUND',
      'SIGHTING',
      'ORG',
    ]);
    expect(parseMapTypes('')).toEqual(['ALERT', 'FOUND', 'SIGHTING', 'ORG']);
  });

  it('accepts the ORG layer alone or with others', () => {
    expect(parseMapTypes('ORG')).toEqual(['ORG']);
    expect(parseMapTypes('ALERT,ORG')).toEqual(['ALERT', 'ORG']);
  });

  it('parses a CSV subset, trimming and de-duplicating', () => {
    expect(parseMapTypes('FOUND')).toEqual(['FOUND']);
    expect(parseMapTypes('SIGHTING, ALERT,ALERT')).toEqual([
      'SIGHTING',
      'ALERT',
    ]);
  });

  it('rejects unknown values', () => {
    expectFieldError(() => parseMapTypes('ALERT,POST'), 'types');
    expectFieldError(() => parseMapTypes('alert'), 'types');
    expectFieldError(() => parseMapTypes(','), 'types');
  });
});

describe('resolveSince', () => {
  const now = new Date('2026-09-26T12:00:00.000Z');

  it(`defaults to ${MAP_DEFAULT_SINCE_DAYS} days before now`, () => {
    expect(resolveSince(undefined, now).toISOString()).toBe(
      '2026-08-27T12:00:00.000Z',
    );
  });

  it('uses the given timestamp', () => {
    expect(resolveSince('2026-09-20T00:00:00.000Z', now).toISOString()).toBe(
      '2026-09-20T00:00:00.000Z',
    );
  });
});
