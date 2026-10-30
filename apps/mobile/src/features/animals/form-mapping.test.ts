import type { Photo, PublicAnimal } from '@patudos/shared';
import {
  animalToForm,
  birthFromForm,
  birthToForm,
  emptyForm,
  formToBody,
  issuesToFieldErrors,
  toggleColor,
  validateForm,
} from './form-mapping';

const NOW = new Date('2026-09-25T12:00:00Z');

function photo(id: string): Photo {
  const v = { url: `https://cdn.test/${id}.webp`, width: 100, height: 100 };
  return { id, thumb: v, medium: v, large: v };
}

const animal: PublicAnimal & { microchip?: string | null } = {
  id: '0b6f0a4e-1d5d-4d7f-9f1a-2c3b4d5e6f70',
  name: 'Bolinhas',
  species: 'DOG',
  breed: { id: 12, species: 'DOG', namePt: 'Labrador', nameEn: 'Labrador' },
  sex: 'FEMALE',
  birthDate: '2022-03-01',
  birthPrecision: 'MONTH',
  size: 'LARGE',
  colors: ['GOLDEN', 'WHITE'],
  distinctiveMarks: 'Mancha no peito',
  neutered: true,
  publicSlug: 'bolinhas-abc',
  photos: [photo('7e2f5f28-2f3e-4c5a-9a6b-1c2d3e4f5a60')],
  owner: {
    id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
    displayName: 'Rita',
    avatar: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    org: null,
  },
  followersCount: 3,
  postsCount: 1,
  followedByMe: false,
  activeAlert: null,
  createdAt: '2026-01-02T00:00:00.000Z',
  microchip: '941000012345678',
};

describe('birthFromForm', () => {
  it('year + month → first of that month with MONTH precision', () => {
    expect(birthFromForm('2022', '3')).toEqual({
      birthDate: '2022-03-01',
      birthPrecision: 'MONTH',
    });
    expect(birthFromForm('2022', '11')).toEqual({
      birthDate: '2022-11-01',
      birthPrecision: 'MONTH',
    });
  });
  it('year only → 1 January with YEAR precision', () => {
    expect(birthFromForm('2020', '')).toEqual({ birthDate: '2020-01-01', birthPrecision: 'YEAR' });
  });
  it('empty → nulls (month alone is ignored)', () => {
    expect(birthFromForm('', '')).toEqual({ birthDate: null, birthPrecision: null });
    expect(birthFromForm('  ', '5')).toEqual({ birthDate: null, birthPrecision: null });
  });
  it('round-trips through birthToForm', () => {
    expect(birthToForm('2022-03-01', 'MONTH')).toEqual({ birthYear: '2022', birthMonth: '3' });
    expect(birthToForm('2020-01-01', 'YEAR')).toEqual({ birthYear: '2020', birthMonth: '' });
    expect(birthToForm('2021-07-09', 'DAY')).toEqual({ birthYear: '2021', birthMonth: '7' });
    expect(birthToForm(null, null)).toEqual({ birthYear: '', birthMonth: '' });
  });
});

describe('formToBody', () => {
  it('maps the neutered tri-state', () => {
    const base = emptyForm();
    expect(formToBody({ ...base, neutered: 'yes' }).neutered).toBe(true);
    expect(formToBody({ ...base, neutered: 'no' }).neutered).toBe(false);
    expect(formToBody({ ...base, neutered: 'unknown' }).neutered).toBeNull();
  });
  it('trims the name, marks and microchip and turns blanks into null', () => {
    const body = formToBody({
      ...emptyForm(),
      name: '  Rex ',
      distinctiveMarks: '   ',
      microchip: ' 941 000 012 345 678 ',
    });
    expect(body.name).toBe('Rex');
    expect(body.distinctiveMarks).toBeNull();
    expect(body.microchip).toBe('941000012345678');
    expect(formToBody(emptyForm()).microchip).toBeNull();
  });
  it('caps colours at 4 and drops the breed for OTHER', () => {
    const body = formToBody({
      ...emptyForm(),
      species: 'OTHER',
      breedId: 3,
      colors: ['BLACK', 'WHITE', 'BROWN', 'GREY', 'GOLDEN'],
    });
    expect(body.colors).toEqual(['BLACK', 'WHITE', 'BROWN', 'GREY']);
    expect(body.breedId).toBeNull();
  });
  it('sends photo ids in order', () => {
    const body = formToBody({ ...emptyForm(), photos: [photo('a'), photo('b')] });
    expect(body.photoIds).toEqual(['a', 'b']);
  });
});

describe('toggleColor', () => {
  it('adds, removes and refuses a fifth colour', () => {
    expect(toggleColor([], 'BLACK')).toEqual(['BLACK']);
    expect(toggleColor(['BLACK'], 'BLACK')).toEqual([]);
    const four = toggleColor(['BLACK', 'WHITE', 'BROWN', 'GREY'], 'GOLDEN');
    expect(four).toEqual(['BLACK', 'WHITE', 'BROWN', 'GREY']);
    expect(toggleColor(four, 'WHITE')).toEqual(['BLACK', 'BROWN', 'GREY']);
  });
});

describe('animalToForm', () => {
  it('prefills from the owner DTO and round-trips back to the same body', () => {
    const values = animalToForm(animal);
    expect(values).toMatchObject({
      name: 'Bolinhas',
      species: 'DOG',
      breedId: 12,
      sex: 'FEMALE',
      birthYear: '2022',
      birthMonth: '3',
      size: 'LARGE',
      colors: ['GOLDEN', 'WHITE'],
      distinctiveMarks: 'Mancha no peito',
      neutered: 'yes',
      microchip: '941000012345678',
    });
    expect(formToBody(values)).toEqual({
      name: 'Bolinhas',
      species: 'DOG',
      breedId: 12,
      sex: 'FEMALE',
      birthDate: '2022-03-01',
      birthPrecision: 'MONTH',
      size: 'LARGE',
      colors: ['GOLDEN', 'WHITE'],
      distinctiveMarks: 'Mancha no peito',
      neutered: true,
      microchip: '941000012345678',
      photoIds: ['7e2f5f28-2f3e-4c5a-9a6b-1c2d3e4f5a60'],
    });
  });
  it('handles the public DTO (no microchip) and unknown fields', () => {
    const values = animalToForm({
      ...animal,
      microchip: undefined,
      breed: null,
      birthDate: null,
      birthPrecision: null,
      neutered: null,
      distinctiveMarks: null,
    });
    expect(values.microchip).toBe('');
    expect(values.breedId).toBeNull();
    expect(values.birthYear).toBe('');
    expect(values.neutered).toBe('unknown');
    expect(values.distinctiveMarks).toBe('');
  });
});

describe('validateForm', () => {
  const valid = { ...emptyForm(), name: 'Rex', colors: ['BLACK' as const] };

  it('accepts a minimal valid form', () => {
    const result = validateForm(valid, { mode: 'create', now: NOW });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.body.name).toBe('Rex');
  });
  it('reports schema errors per field', () => {
    const result = validateForm(
      { ...valid, name: '', colors: [], microchip: '123' },
      { mode: 'create', now: NOW },
    );
    expect(result).toEqual({
      ok: false,
      errors: { name: 'name', colors: 'colors', microchip: 'microchip' },
    });
  });
  it('rejects bad or future birth values', () => {
    expect(validateForm({ ...valid, birthYear: '99' }, { mode: 'create', now: NOW })).toEqual({
      ok: false,
      errors: { birthYear: 'birthYear' },
    });
    expect(validateForm({ ...valid, birthYear: '2027' }, { mode: 'create', now: NOW })).toEqual({
      ok: false,
      errors: { birthYear: 'birthYear' },
    });
    expect(
      validateForm({ ...valid, birthYear: '2026', birthMonth: '12' }, { mode: 'create', now: NOW }),
    ).toEqual({ ok: false, errors: { birthMonth: 'birthMonth' } });
    expect(validateForm({ ...valid, birthMonth: '4' }, { mode: 'create', now: NOW })).toEqual({
      ok: false,
      errors: { birthYear: 'birthYear' },
    });
  });
  it('maps API validation details onto fields', () => {
    expect(
      issuesToFieldErrors([
        { field: 'microchip' },
        { field: 'birthDate' },
        { field: 'somethingElse' },
        { path: ['colors', 0] },
      ]),
    ).toEqual({ microchip: 'microchip', birthYear: 'birthYear', colors: 'colors' });
  });
});
