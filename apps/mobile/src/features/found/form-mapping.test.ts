import { FOUND_MAX_PHOTOS, FOUND_NOTE_MAX } from '@patudos/shared';
import {
  emptyFoundForm,
  type FoundFormValues,
  formToBody,
  toggleFoundColor,
  validateFoundForm,
} from './form-mapping';

const NOW = new Date('2026-09-26T12:00:00.000Z');
const PHOTO = '7e2f5f28-2f3e-4c5a-9a6b-1c2d3e4f5a60';

const filled = (over: Partial<FoundFormValues> = {}): FoundFormValues => ({
  ...emptyFoundForm(NOW),
  species: 'DOG',
  size: 'MEDIUM',
  colors: ['BLACK', 'WHITE'],
  location: { lat: 41.15, lng: -8.61 },
  ...over,
});

describe('emptyFoundForm', () => {
  it('starts at "now", with the animal with me and nothing picked yet', () => {
    expect(emptyFoundForm(NOW)).toEqual({
      species: null,
      size: null,
      colors: [],
      sex: 'UNKNOWN',
      custody: 'WITH_ME',
      location: null,
      foundAt: NOW.toISOString(),
      note: '',
    });
  });
});

describe('toggleFoundColor', () => {
  it('adds and removes colours', () => {
    expect(toggleFoundColor(['BLACK'], 'WHITE')).toEqual(['BLACK', 'WHITE']);
    expect(toggleFoundColor(['BLACK', 'WHITE'], 'BLACK')).toEqual(['WHITE']);
  });

  it('returns null instead of a fifth colour', () => {
    const four = ['BLACK', 'WHITE', 'BROWN', 'GREY'] as const;
    expect(toggleFoundColor([...four], 'GOLDEN')).toBeNull();
    expect(toggleFoundColor([...four], 'GREY')).toEqual(['BLACK', 'WHITE', 'BROWN']);
  });
});

describe('formToBody', () => {
  it('trims the note (empty → null) and attaches the photo ids', () => {
    expect(formToBody(filled({ note: '  Coleira azul  ' }), [PHOTO])).toEqual({
      species: 'DOG',
      size: 'MEDIUM',
      colors: ['BLACK', 'WHITE'],
      sex: 'UNKNOWN',
      custody: 'WITH_ME',
      note: 'Coleira azul',
      location: { lat: 41.15, lng: -8.61 },
      foundAt: NOW.toISOString(),
      photoIds: [PHOTO],
    });
    expect(formToBody(filled({ note: '   ' }), []).note).toBeNull();
  });
});

describe('validateFoundForm', () => {
  it('returns the body when everything is valid', () => {
    const result = validateFoundForm(filled(), [PHOTO], NOW);
    expect(result).toEqual({ ok: true, body: formToBody(filled(), [PHOTO]) });
  });

  it('maps every missing field to its message key', () => {
    const result = validateFoundForm(emptyFoundForm(NOW), [], NOW);
    expect(result).toEqual({
      ok: false,
      errors: {
        species: { key: 'found.form.errors.species' },
        size: { key: 'found.form.errors.size' },
        colors: { key: 'found.form.errors.colors' },
        location: { key: 'found.form.errors.location' },
      },
    });
  });

  it('limits the note and the photos with their maximum as a parameter', () => {
    const photos = Array.from({ length: FOUND_MAX_PHOTOS + 1 }, () => PHOTO);
    const result = validateFoundForm(filled({ note: 'x'.repeat(FOUND_NOTE_MAX + 1) }), photos, NOW);
    expect(result).toEqual({
      ok: false,
      errors: {
        note: { key: 'found.form.errors.note', params: { max: FOUND_NOTE_MAX } },
        photoIds: { key: 'found.form.errors.photoIds', params: { max: FOUND_MAX_PHOTOS } },
      },
    });
  });

  it('rejects a date in the future (beyond a minute of clock skew)', () => {
    const later = new Date(NOW.getTime() + 5 * 60_000).toISOString();
    expect(validateFoundForm(filled({ foundAt: later }), [], NOW)).toEqual({
      ok: false,
      errors: { foundAt: { key: 'found.form.errors.FOUND_AT_IN_FUTURE' } },
    });
    const skew = new Date(NOW.getTime() + 30_000).toISOString();
    expect(validateFoundForm(filled({ foundAt: skew }), [], NOW).ok).toBe(true);
  });
});
