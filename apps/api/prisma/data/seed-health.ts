import { type HealthEntryType } from '@patudos/shared';

/**
 * Health booklet seed (item 4): a few entries on Ana's Bolinhas and Mia — due tomorrow, one
 * overdue, a weight history — and one on Rui's Thor (Ana must never see it). Bolinhas has the
 * seed's ACTIVE alert, so its entries get no reminders (decision 175: the app says "em pausa");
 * Mia's pipette, due tomorrow too, is the one the 09:00 job really pushes. Fixed ids, `upsert`
 * by id; dates are offsets from Lisbon's today, recomputed (and the reminder marks cleared) on
 * every `pnpm seed`, so the emulator always shows "amanhã" and "em atraso" (decision 159).
 */
export interface SeedHealthEntry {
  id: string;
  ownerEmail: string;
  animalName: string;
  type: HealthEntryType;
  title: string | null;
  /** Days from today (negative = past). */
  dateOffset: number;
  nextDueOffset: number | null;
  weightKg?: number;
}

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(400 + n).padStart(12, '0')}`;
const ANA = 'ana.silva@patudos.dev';

export const SEED_HEALTH: SeedHealthEntry[] = [
  // Last year's rabies shot, closed by this year's (same series).
  {
    id: id(1),
    ownerEmail: ANA,
    animalName: 'Bolinhas',
    type: 'VACCINE',
    title: 'Raiva',
    dateOffset: -730,
    nextDueOffset: -364,
  },
  // Due tomorrow, but Bolinhas is lost (ACTIVE alert): no push, "Lembretes em pausa" in the app.
  {
    id: id(2),
    ownerEmail: ANA,
    animalName: 'Bolinhas',
    type: 'VACCINE',
    title: 'Raiva',
    dateOffset: -364,
    nextDueOffset: 1,
  },
  // Overdue by 10 days: shown in "Em atraso", never pushed again.
  {
    id: id(3),
    ownerEmail: ANA,
    animalName: 'Bolinhas',
    type: 'DEWORMING_INTERNAL',
    title: 'Milbemax',
    dateOffset: -100,
    nextDueOffset: -10,
  },
  {
    id: id(4),
    ownerEmail: ANA,
    animalName: 'Bolinhas',
    type: 'VACCINE',
    title: 'Polivalente (DHPPi)',
    dateOffset: -150,
    nextDueOffset: 215,
  },
  {
    id: id(5),
    ownerEmail: ANA,
    animalName: 'Bolinhas',
    type: 'VET_VISIT',
    title: 'Revisão anual',
    dateOffset: -150,
    nextDueOffset: null,
  },
  {
    id: id(6),
    ownerEmail: ANA,
    animalName: 'Bolinhas',
    type: 'WEIGHT',
    title: null,
    dateOffset: -180,
    nextDueOffset: null,
    weightKg: 11.8,
  },
  {
    id: id(7),
    ownerEmail: ANA,
    animalName: 'Bolinhas',
    type: 'WEIGHT',
    title: null,
    dateOffset: -90,
    nextDueOffset: null,
    weightKg: 12.1,
  },
  {
    id: id(8),
    ownerEmail: ANA,
    animalName: 'Bolinhas',
    type: 'WEIGHT',
    title: null,
    dateOffset: -7,
    nextDueOffset: null,
    weightKg: 12.4,
  },
  {
    id: id(9),
    ownerEmail: ANA,
    animalName: 'Mia',
    type: 'DEWORMING_EXTERNAL',
    title: 'Pipeta antiparasitária',
    // Monthly, due tomorrow: the 09:00 job of tomorrow sends its DUE milestone to Ana.
    dateOffset: -29,
    nextDueOffset: 1,
  },
  {
    id: id(10),
    ownerEmail: 'rui.costa@patudos.dev',
    animalName: 'Thor',
    type: 'MEDICATION',
    title: 'Anti-inflamatório',
    dateOffset: -3,
    nextDueOffset: 4,
  },
];
