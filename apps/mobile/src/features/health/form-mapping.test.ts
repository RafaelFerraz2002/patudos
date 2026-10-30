import { type HealthEntry } from '@patudos/shared';
import {
  addMonthsIso,
  apiDetailsToErrors,
  emptyHealthForm,
  entryToForm,
  type HealthFormValues,
  nextDueFor,
  prefillFromEntry,
  toUpdateBody,
  validateHealthForm,
} from './form-mapping';

const TODAY = '2026-10-30';

const entry = (over: Partial<HealthEntry> = {}): HealthEntry => ({
  id: '5b9c1c2e-3a4f-4b8e-9c1d-2e3f4a5b6c7d',
  animalId: '0b6f0a4e-1d5d-4d7f-9f1a-2c3b4d5e6f70',
  type: 'VACCINE',
  date: '2025-11-02',
  title: 'Raiva',
  weightKg: null,
  notes: null,
  nextDueAt: '2026-11-02',
  pending: true,
  createdAt: '2025-11-02T10:00:00.000Z',
  updatedAt: '2025-11-02T10:00:00.000Z',
  ...over,
});

const form = (over: Partial<HealthFormValues> = {}): HealthFormValues => ({
  ...emptyHealthForm(TODAY),
  ...over,
});

describe('addMonthsIso', () => {
  it('adds calendar months and clamps to the end of a shorter month', () => {
    expect(addMonthsIso('2026-10-30', 1)).toBe('2026-11-30');
    expect(addMonthsIso('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonthsIso('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonthsIso('2026-11-15', 3)).toBe('2027-02-15');
    expect(addMonthsIso('2028-02-29', 12)).toBe('2029-02-28');
  });
});

describe('emptyHealthForm', () => {
  it('starts as a vaccine done today, with no next date', () => {
    expect(emptyHealthForm(TODAY)).toEqual({
      type: 'VACCINE',
      date: TODAY,
      title: '',
      weight: '',
      notes: '',
      nextDueMode: 'none',
      nextDueOther: null,
    });
  });
});

describe('nextDueFor', () => {
  it('derives the presets from the form date, so changing the date moves them', () => {
    expect(nextDueFor(form({ nextDueMode: 'oneMonth' }))).toBe('2026-11-30');
    expect(nextDueFor(form({ nextDueMode: 'threeMonths', date: '2026-08-01' }))).toBe('2026-11-01');
    expect(nextDueFor(form({ nextDueMode: 'oneYear' }))).toBe('2027-10-30');
    expect(nextDueFor(form({ nextDueMode: 'other', nextDueOther: '2026-12-24' }))).toBe(
      '2026-12-24',
    );
    expect(nextDueFor(form({ nextDueMode: 'other', nextDueOther: null }))).toBeNull();
    expect(nextDueFor(form({ nextDueMode: 'none', nextDueOther: '2026-12-24' }))).toBeNull();
  });

  it('a weight never has a next date', () => {
    expect(nextDueFor(form({ type: 'WEIGHT', nextDueMode: 'oneMonth' }))).toBeNull();
  });
});

describe('validateHealthForm', () => {
  it('a vaccine: trimmed title, next date from the preset, no weight', () => {
    const result = validateHealthForm(
      form({ title: '  Raiva ', notes: ' ', nextDueMode: 'oneYear' }),
      TODAY,
    );
    expect(result).toEqual({
      ok: true,
      body: {
        type: 'VACCINE',
        date: TODAY,
        title: 'Raiva',
        weightKg: null,
        notes: null,
        nextDueAt: '2027-10-30',
      },
    });
  });

  it('a weight with a decimal comma; the hidden title and next date are dropped', () => {
    const result = validateHealthForm(
      form({ type: 'WEIGHT', weight: '4,35', title: 'leftover', nextDueMode: 'oneMonth' }),
      TODAY,
    );
    expect(result).toEqual({
      ok: true,
      body: {
        type: 'WEIGHT',
        date: TODAY,
        title: null,
        weightKg: 4.35,
        notes: null,
        nextDueAt: null,
      },
    });
  });

  it('maps the shared rules to form messages', () => {
    const result = validateHealthForm(form({ title: ' ', date: '2026-11-05' }), TODAY);
    expect(result).toEqual({
      ok: false,
      errors: {
        title: { key: 'health.form.errors.required' },
        date: { key: 'health.form.errors.notFuture' },
      },
    });
  });

  it('weight: empty, unreadable, too many decimals and out of range', () => {
    const errorFor = (weight: string) => {
      const r = validateHealthForm(form({ type: 'WEIGHT', weight }), TODAY);
      return r.ok ? null : r.errors.weightKg;
    };
    expect(errorFor('')).toEqual({ key: 'health.form.errors.required' });
    expect(errorFor('abc')).toEqual({ key: 'health.form.errors.weightFormat' });
    expect(errorFor('1.234,5')).toEqual({ key: 'health.form.errors.weightFormat' });
    expect(errorFor('12,345')).toEqual({ key: 'health.form.errors.decimals' });
    expect(errorFor('0,04')).toEqual({ key: 'health.form.errors.weightRange' });
    expect(errorFor('150,01')).toEqual({ key: 'health.form.errors.weightRange' });
    expect(errorFor('12,4')).toBeNull();
  });

  it('a date before 2000 says so', () => {
    const r = validateHealthForm(form({ title: 'Raiva', date: '1999-12-31' }), TODAY);
    expect(r).toEqual({ ok: false, errors: { date: { key: 'health.form.errors.dateRange' } } });
  });

  it('"Outra data" without a day picked asks for one', () => {
    const r = validateHealthForm(form({ title: 'Raiva', nextDueMode: 'other' }), TODAY);
    expect(r).toEqual({ ok: false, errors: { nextDueAt: { key: 'health.form.errors.required' } } });
  });

  it('a next date on or before the entry date', () => {
    const r = validateHealthForm(
      form({ title: 'Raiva', nextDueMode: 'other', nextDueOther: TODAY }),
      TODAY,
    );
    expect(r).toEqual({
      ok: false,
      errors: { nextDueAt: { key: 'health.form.errors.afterDate' } },
    });
  });
});

describe('toUpdateBody', () => {
  it('drops the type: it never changes on PATCH', () => {
    expect(toUpdateBody({ type: 'VACCINE', date: TODAY, title: 'Raiva', nextDueAt: null })).toEqual(
      { date: TODAY, title: 'Raiva', nextDueAt: null },
    );
  });
});

describe('entryToForm', () => {
  it('recognises a preset interval', () => {
    expect(entryToForm(entry())).toMatchObject({
      type: 'VACCINE',
      date: '2025-11-02',
      title: 'Raiva',
      nextDueMode: 'oneYear',
      nextDueOther: null,
    });
    expect(entryToForm(entry({ nextDueAt: '2026-02-02' })).nextDueMode).toBe('threeMonths');
  });

  it('keeps any other next date as "Outra data", and none as "Sem data"', () => {
    expect(entryToForm(entry({ nextDueAt: '2026-03-15' }))).toMatchObject({
      nextDueMode: 'other',
      nextDueOther: '2026-03-15',
    });
    expect(entryToForm(entry({ nextDueAt: null })).nextDueMode).toBe('none');
  });

  it('shows a weight with the locale decimal separator', () => {
    const weight = entry({ type: 'WEIGHT', title: null, nextDueAt: null, weightKg: 12.4 });
    expect(entryToForm(weight).weight).toBe('12,4');
    expect(entryToForm(weight, '.').weight).toBe('12.4');
    expect(entryToForm(entry({ notes: 'Braço esquerdo' })).notes).toBe('Braço esquerdo');
  });
});

describe('prefillFromEntry ("Registar como feito")', () => {
  it('same type and title, done today, next one after the same preset interval', () => {
    expect(prefillFromEntry(entry(), TODAY)).toEqual({
      type: 'VACCINE',
      date: TODAY,
      title: 'Raiva',
      weight: '',
      notes: '',
      nextDueMode: 'oneYear',
      nextDueOther: null,
    });
  });

  it('any other interval is kept in days from today', () => {
    const pipette = entry({
      type: 'DEWORMING_EXTERNAL',
      title: 'Pipeta',
      date: '2026-10-05',
      nextDueAt: '2026-11-04',
    });
    expect(prefillFromEntry(pipette, TODAY)).toMatchObject({
      type: 'DEWORMING_EXTERNAL',
      title: 'Pipeta',
      nextDueMode: 'other',
      nextDueOther: '2026-11-29',
    });
  });

  it('without a next date, none is proposed', () => {
    expect(prefillFromEntry(entry({ nextDueAt: null }), TODAY).nextDueMode).toBe('none');
  });
});

describe('apiDetailsToErrors', () => {
  it('reads the 422 details of the booklet (first known constraint per field)', () => {
    expect(
      apiDetailsToErrors([
        { field: 'nextDueAt', constraints: ['afterDate'] },
        { field: 'title', constraints: ['isString', 'maxLength'] },
        { field: 'unknown', constraints: ['required'] },
        'junk',
      ]),
    ).toEqual({
      nextDueAt: { key: 'health.form.errors.afterDate' },
      title: { key: 'health.form.errors.maxLength' },
    });
    expect(apiDetailsToErrors(undefined)).toEqual({});
  });

  it('a field with only unknown constraints still gets a generic message', () => {
    expect(apiDetailsToErrors([{ field: 'date', constraints: ['isDateString'] }])).toEqual({
      date: { key: 'health.form.errors.required' },
    });
  });
});
