import { describe, expect, it } from 'vitest';
import { en, ptPT } from '../i18n/index.js';
import {
  addDaysIso,
  daysBetweenIso,
  dueStatus,
  healthEntryIssues,
  healthReminderText,
  healthSeriesKey,
  joinHumanList,
  lisbonTodayIso,
  localTodayIso,
  parseWeightInput,
  relativeDayLabel,
  reminderMilestones,
  type HealthEntryInput,
  type Translate,
} from './health-booklet-rules.js';
import {
  HEALTH_ENTRY_TYPE_LIST,
  healthEntrySchema,
  healthReminderPayloadSchema,
  type HealthReminderPayload,
} from './health-booklet.js';

const TODAY = '2026-11-06';

/** A tiny i18next-like `t` over a dictionary (dotted keys, `{{x}}` params). */
function translator(dict: unknown): Translate {
  return (key, params = {}) => {
    const value = key
      .split('.')
      .reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], dict);
    if (typeof value !== 'string') throw new Error(`missing key ${key}`);
    return value.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k: string) => String(params[k] ?? ''));
  };
}

describe('calendar helpers', () => {
  it('adds days across months, years and leap days', () => {
    expect(addDaysIso('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysIso('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDaysIso('2028-03-01', -1)).toBe('2028-02-29');
    expect(addDaysIso('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDaysIso('2026-11-06', -7)).toBe('2026-10-30');
  });

  it('counts days from a to b', () => {
    expect(daysBetweenIso('2026-11-06', '2026-11-13')).toBe(7);
    expect(daysBetweenIso('2026-11-13', '2026-11-06')).toBe(-7);
    expect(daysBetweenIso('2026-12-31', '2027-01-01')).toBe(1);
    // Across the DST change (29/03 and 25/10 in Lisbon): still whole days.
    expect(daysBetweenIso('2026-03-28', '2026-03-30')).toBe(2);
    expect(daysBetweenIso('2026-10-24', '2026-10-26')).toBe(2);
  });

  it("lisbonTodayIso is Lisbon's calendar day", () => {
    // Clocks go forward at 01:00 UTC on 29/03: 00:30 UTC is still 00:30 WET.
    expect(lisbonTodayIso(new Date('2026-03-29T00:30:00Z'))).toBe('2026-03-29');
    expect(lisbonTodayIso(new Date('2026-03-28T23:30:00Z'))).toBe('2026-03-28');
    // Summer time (UTC+1): 23:30 UTC on 24/10 is already 25/10 in Lisbon.
    expect(lisbonTodayIso(new Date('2026-10-24T23:30:00Z'))).toBe('2026-10-25');
    // Winter (UTC+0).
    expect(lisbonTodayIso(new Date('2026-12-31T23:59:00Z'))).toBe('2026-12-31');
    expect(lisbonTodayIso(new Date('2027-01-01T00:00:00Z'))).toBe('2027-01-01');
  });

  it("localTodayIso is the device's local calendar day", () => {
    expect(localTodayIso(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(localTodayIso(new Date(2026, 11, 31, 0, 0))).toBe('2026-12-31');
  });
});

describe('healthSeriesKey', () => {
  it('normalises the title (case, accents, spaces) for vaccines, visits, medication and external deworming', () => {
    expect(healthSeriesKey('VACCINE', 'Raiva')).toBe('raiva');
    expect(healthSeriesKey('VACCINE', '  RÁIVA  ')).toBe('raiva');
    expect(healthSeriesKey('VACCINE', 'Polivalente   (DHPPi)')).toBe('polivalente (dhppi)');
    expect(healthSeriesKey('MEDICATION', 'Anti-inflamatório')).toBe('anti-inflamatorio');
    expect(healthSeriesKey('VET_VISIT', 'Revisão\tanual')).toBe('revisao anual');
    // A collar and a monthly pipette are separate series (#47, decision 28).
    expect(healthSeriesKey('DEWORMING_EXTERNAL', '  Coleira  ESCALIBOR ')).toBe(
      'coleira escalibor',
    );
    expect(healthSeriesKey('DEWORMING_EXTERNAL', 'Pipeta')).toBe('pipeta');
  });

  it('is empty for internal deworming and weight (one series per type)', () => {
    expect(healthSeriesKey('DEWORMING_INTERNAL', 'Milbemax')).toBe('');
    expect(healthSeriesKey('WEIGHT', null)).toBe('');
  });
});

describe('healthEntryIssues', () => {
  const issues = (entry: HealthEntryInput) =>
    healthEntryIssues(entry, TODAY).map((i) => `${i.field}:${i.constraint}`);
  const vaccine: HealthEntryInput = {
    type: 'VACCINE',
    date: '2026-10-01',
    title: 'Raiva',
    nextDueAt: '2027-10-01',
  };
  const weight: HealthEntryInput = { type: 'WEIGHT', date: '2026-10-01', weightKg: 12.4 };

  it('accepts a valid entry of every type', () => {
    for (const type of HEALTH_ENTRY_TYPE_LIST) {
      const entry: HealthEntryInput =
        type === 'WEIGHT' ? weight : { type, date: '2026-10-01', title: 'Algo', notes: 'ok' };
      expect(issues(entry), type).toEqual([]);
    }
    expect(issues(vaccine)).toEqual([]);
    // The date may be today + 1 (an owner west of Lisbon just before midnight).
    expect(issues({ ...vaccine, date: '2026-11-07', nextDueAt: null })).toEqual([]);
    // A next date in the past is fine (an overdue deworming).
    expect(issues({ ...vaccine, date: '2026-01-01', nextDueAt: '2026-04-01' })).toEqual([]);
    expect(issues({ ...weight, weightKg: 0.05 })).toEqual([]);
    expect(issues({ ...weight, weightKg: 150 })).toEqual([]);
  });

  it('weight: required, 0.05–150 kg, two decimals; no title or next date', () => {
    expect(issues({ ...weight, weightKg: null })).toEqual(['weightKg:required']);
    expect(issues({ ...weight, weightKg: undefined })).toEqual(['weightKg:required']);
    expect(issues({ ...weight, weightKg: 0.04 })).toEqual(['weightKg:range']);
    expect(issues({ ...weight, weightKg: 150.01 })).toEqual(['weightKg:range']);
    expect(issues({ ...weight, weightKg: 12.345 })).toEqual(['weightKg:decimals']);
    expect(issues({ ...weight, weightKg: Number.NaN })).toEqual(['weightKg:required']);
    expect(issues({ ...weight, title: 'Peso' })).toEqual(['title:mustBeEmpty']);
    expect(issues({ ...weight, nextDueAt: '2026-12-01' })).toEqual(['nextDueAt:mustBeEmpty']);
    // A blank title is no title.
    expect(issues({ ...weight, title: '   ' })).toEqual([]);
  });

  it('other types: title required (1–80 after trim), no weight', () => {
    expect(issues({ ...vaccine, title: undefined })).toEqual(['title:required']);
    expect(issues({ ...vaccine, title: '   ' })).toEqual(['title:required']);
    expect(issues({ ...vaccine, title: 'x'.repeat(81) })).toEqual(['title:maxLength']);
    expect(issues({ ...vaccine, title: ` ${'x'.repeat(80)} ` })).toEqual([]);
    expect(issues({ ...vaccine, weightKg: 3 })).toEqual(['weightKg:mustBeEmpty']);
  });

  it('date: valid, from 2000-01-01, at most today + 1', () => {
    expect(issues({ ...vaccine, date: '1999-12-31', nextDueAt: null })).toEqual(['date:range']);
    expect(issues({ ...vaccine, date: '2000-01-01', nextDueAt: null })).toEqual([]);
    expect(issues({ ...vaccine, date: '2026-11-08', nextDueAt: null })).toEqual(['date:notFuture']);
    expect(issues({ ...vaccine, date: '2026-02-30', nextDueAt: null })).toEqual(['date:required']);
    expect(issues({ ...vaccine, date: 'ontem', nextDueAt: null })).toEqual(['date:required']);
  });

  it('nextDueAt: after the date, at most 10 years later', () => {
    expect(issues({ ...vaccine, nextDueAt: '2026-10-01' })).toEqual(['nextDueAt:afterDate']);
    expect(issues({ ...vaccine, nextDueAt: '2026-09-30' })).toEqual(['nextDueAt:afterDate']);
    expect(issues({ ...vaccine, nextDueAt: '2036-10-01' })).toEqual([]);
    expect(issues({ ...vaccine, nextDueAt: '2036-10-02' })).toEqual(['nextDueAt:tooFar']);
    expect(issues({ ...vaccine, nextDueAt: '2027-13-01' })).toEqual(['nextDueAt:required']);
  });

  it('notes at most 1000 characters', () => {
    expect(issues({ ...vaccine, notes: 'x'.repeat(1000) })).toEqual([]);
    expect(issues({ ...vaccine, notes: 'x'.repeat(1001) })).toEqual(['notes:maxLength']);
  });
});

describe('reminderMilestones and dueStatus', () => {
  const due = '2026-11-13';
  const at = (offset: number) => reminderMilestones(due, addDaysIso(due, offset));

  it('EARLY on D−7 and D−6, DUE on D and D+1, nothing else', () => {
    expect(at(-8)).toEqual([]);
    expect(at(-7)).toEqual(['EARLY']);
    expect(at(-6)).toEqual(['EARLY']);
    for (const d of [-5, -4, -3, -2, -1]) expect(at(d), String(d)).toEqual([]);
    expect(at(0)).toEqual(['DUE']);
    expect(at(1)).toEqual(['DUE']);
    expect(at(2)).toEqual([]);
    expect(at(30)).toEqual([]);
  });

  it('across a year change and 29/02', () => {
    expect(reminderMilestones('2027-01-03', '2026-12-27')).toEqual(['EARLY']);
    expect(reminderMilestones('2027-01-01', '2026-12-31')).toEqual([]);
    expect(reminderMilestones('2027-01-01', '2027-01-02')).toEqual(['DUE']);
    expect(reminderMilestones('2028-03-07', '2028-02-29')).toEqual(['EARLY']);
    expect(reminderMilestones('2028-02-29', '2028-03-01')).toEqual(['DUE']);
  });

  it('dueStatus: overdue, today, within 30 days, later', () => {
    expect(dueStatus('2026-11-05', TODAY)).toBe('OVERDUE');
    expect(dueStatus(TODAY, TODAY)).toBe('TODAY');
    expect(dueStatus('2026-11-07', TODAY)).toBe('SOON');
    expect(dueStatus('2026-12-06', TODAY)).toBe('SOON');
    expect(dueStatus('2026-12-07', TODAY)).toBe('LATER');
  });

  it('relativeDayLabel', () => {
    expect(relativeDayLabel(TODAY, TODAY)).toEqual({ key: 'today', date: '06/11' });
    expect(relativeDayLabel('2026-11-07', TODAY)).toEqual({ key: 'tomorrow', date: '07/11' });
    expect(relativeDayLabel('2026-11-05', TODAY)).toEqual({ key: 'yesterday', date: '05/11' });
    expect(relativeDayLabel('2026-11-13', TODAY)).toEqual({ key: 'onDate', date: '13/11' });
  });
});

describe('healthReminderText', () => {
  const pt = translator(ptPT);
  const english = translator(en);
  const item = (
    over: Partial<HealthReminderPayload['items'][number]>,
  ): HealthReminderPayload['items'][number] => ({
    entryId: '00000000-0000-4000-8000-000000000001',
    type: 'VACCINE',
    title: 'Raiva',
    dueOn: TODAY,
    milestone: 'DUE',
    ...over,
  });
  const payload = (
    items: HealthReminderPayload['items'],
    moreCount = 0,
  ): HealthReminderPayload => ({
    animalId: '00000000-0000-4000-8000-000000000002',
    animalName: 'Bolinhas',
    items,
    moreCount,
  });

  it('one item due today', () => {
    expect(healthReminderText(payload([item({})]), TODAY, pt)).toEqual({
      title: 'Bolinhas: cuidados de saúde',
      body: 'Vacina (Raiva) — hoje',
    });
    expect(healthReminderText(payload([item({})]), TODAY, english)).toEqual({
      title: 'Bolinhas: health care',
      body: 'Vaccine (Raiva) — today',
    });
  });

  it('groups DUE items with "e" and adds the EARLY ones after', () => {
    const text = healthReminderText(
      payload([
        item({}),
        item({ type: 'DEWORMING_INTERNAL', title: 'Milbemax' }),
        item({ type: 'MEDICATION', title: 'Antibiótico', dueOn: '2026-11-13', milestone: 'EARLY' }),
      ]),
      TODAY,
      pt,
    );
    expect(text.body).toBe(
      'Vacina (Raiva) e desparasitação interna (Milbemax) — hoje; a seguir: medicação (Antibiótico) — dia 13/11',
    );
  });

  it('says "ontem" for a catch-up and counts the rest', () => {
    const text = healthReminderText(payload([item({ dueOn: '2026-11-05' })], 2), TODAY, pt);
    expect(text.body).toBe('Vacina (Raiva) — ontem; e mais 2');
    const later = healthReminderText(
      payload([item({ dueOn: '2026-11-05' })], 2),
      '2026-11-08',
      english,
    );
    expect(later.body).toBe('Vaccine (Raiva) — on 05/11; and 2 more');
  });

  it('joinHumanList', () => {
    expect(joinHumanList([], 'e')).toBe('');
    expect(joinHumanList(['a'], 'e')).toBe('a');
    expect(joinHumanList(['a', 'b'], 'e')).toBe('a e b');
    expect(joinHumanList(['a', 'b', 'c'], 'and')).toBe('a, b and c');
  });
});

describe('parseWeightInput', () => {
  it('accepts a comma or a dot and at most two decimals', () => {
    expect(parseWeightInput('12,4')).toBe(12.4);
    expect(parseWeightInput('12.40')).toBe(12.4);
    expect(parseWeightInput(' 0,05 ')).toBe(0.05);
    expect(parseWeightInput('7')).toBe(7);
    expect(parseWeightInput('1.234,5')).toBeNull();
    expect(parseWeightInput('abc')).toBeNull();
    expect(parseWeightInput('12,345')).toBeNull();
    expect(parseWeightInput('')).toBeNull();
  });
});

describe('contract schemas', () => {
  it('healthEntrySchema has no internal fields', () => {
    const entry = {
      id: '00000000-0000-4000-8000-000000000001',
      animalId: '00000000-0000-4000-8000-000000000002',
      type: 'WEIGHT',
      date: '2026-10-01',
      title: null,
      weightKg: 12.4,
      notes: null,
      nextDueAt: null,
      pending: false,
      createdAt: '2026-10-01T10:00:00.000Z',
      updatedAt: '2026-10-01T10:00:00.000Z',
    };
    expect(healthEntrySchema.strict().parse(entry)).toEqual(entry);
  });

  it('healthReminderPayloadSchema', () => {
    expect(
      healthReminderPayloadSchema.safeParse({
        animalId: '00000000-0000-4000-8000-000000000002',
        animalName: 'Bolinhas',
        items: [
          {
            entryId: '00000000-0000-4000-8000-000000000001',
            type: 'VACCINE',
            title: 'Raiva',
            dueOn: TODAY,
            milestone: 'DUE',
          },
        ],
        moreCount: 0,
      }).success,
    ).toBe(true);
    expect(healthReminderPayloadSchema.safeParse({ animalId: 'x' }).success).toBe(false);
  });
});
