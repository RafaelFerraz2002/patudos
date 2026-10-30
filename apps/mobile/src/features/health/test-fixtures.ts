import {
  addDaysIso,
  type HealthEntry,
  localTodayIso,
  type UpcomingHealthItem,
} from '@patudos/shared';

/** Health booklet data for the Jest tests (never imported by the app). Dates relative to today. */
export const ANIMAL_ID = '0b6f0a4e-1d5d-4d7f-9f1a-2c3b4d5e6f70';
export const TODAY = localTodayIso(new Date());
export const day = (offset: number) => addDaysIso(TODAY, offset);

let seq = 0;
const uuid = () => `5b9c1c2e-3a4f-4b8e-9c1d-${String(++seq).padStart(12, '0')}`;

export function healthEntry(over: Partial<HealthEntry> = {}): HealthEntry {
  return {
    id: uuid(),
    animalId: ANIMAL_ID,
    type: 'VACCINE',
    date: day(-30),
    title: 'Raiva',
    weightKg: null,
    notes: null,
    nextDueAt: null,
    pending: false,
    createdAt: '2026-10-01T10:00:00.000Z',
    updatedAt: '2026-10-01T10:00:00.000Z',
    ...over,
  };
}

export function upcomingItem(
  over: Partial<UpcomingHealthItem> = {},
  animalName = 'Bolinhas',
): UpcomingHealthItem {
  return {
    ...healthEntry({ nextDueAt: day(1), pending: true }),
    animal: { id: ANIMAL_ID, name: animalName, species: 'DOG', photo: null },
    ...over,
  };
}

export const page = <T>(items: T[], nextCursor: string | null = null) => ({ items, nextCursor });
