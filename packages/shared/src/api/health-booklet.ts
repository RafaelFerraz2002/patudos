import { z } from 'zod';
import { HEALTH_ENTRY_TYPES, type HealthEntryType, SPECIES } from '../enums.js';
import { photoSchema } from './media.js';
import { cursorPageSchema } from './pagination.js';

/**
 * Health booklet ("Saúde"): per animal, owner-only everywhere. Dates are calendar days
 * (`YYYY-MM-DD`), never instants. Rules shared by the API and the app live in
 * health-booklet-rules.ts. Spec: docs/superpowers/plans/2026-10-30-health-booklet.md.
 */
export const HEALTH_WEIGHT_KG = { min: 0.05, max: 150 } as const;
export const HEALTH_TITLE_MAX = 80;
export const HEALTH_NOTES_MAX = 1000;
export const HEALTH_MIN_DATE = '2000-01-01';
export const HEALTH_NEXT_DUE_MAX_YEARS = 10;
export const HEALTH_MAX_ENTRIES_PER_ANIMAL = 500;
/** The EARLY reminder milestone is this many days before `nextDueAt`. */
export const HEALTH_EARLY_REMINDER_DAYS = 7;
/** A milestone missed by the daily run is still sent this many days later ("ontem"). */
export const HEALTH_REMINDER_CATCHUP_DAYS = 1;
/** Items listed in one reminder (the rest are `moreCount`). */
export const HEALTH_REMINDER_MAX_ITEMS = 5;
/** "Próximos 30 dias" group in the app. */
export const HEALTH_SOON_DAYS = 30;
/**
 * Android notification channel of HEALTH_REMINDER pushes (default importance, sent with normal
 * priority): routine care is never as loud as a lost animal, and muting it in the phone's
 * settings leaves the lost-animal alerts of the default channel on (decision 174).
 */
export const HEALTH_REMINDER_ANDROID_CHANNEL = 'health';
/**
 * Types with a single series per animal (`seriesKey` is empty). External deworming is per product
 * (a leishmaniasis collar and a monthly pipette run side by side; #47, decision 28).
 */
export const HEALTH_SERIES_BY_TYPE_ONLY = [
  'DEWORMING_INTERNAL',
  'WEIGHT',
] as const satisfies readonly HealthEntryType[];
/** Iterable copy of the entry types (tests, filters). */
export const HEALTH_ENTRY_TYPE_LIST: readonly HealthEntryType[] = HEALTH_ENTRY_TYPES;

export const isoDateSchema = z.iso.date();

export const createHealthEntryBodySchema = z.object({
  type: z.enum(HEALTH_ENTRY_TYPES),
  date: isoDateSchema,
  /** Vaccine, product, reason or medicine. Required except for WEIGHT, where it must be empty. */
  title: z.string().max(HEALTH_TITLE_MAX).nullable().optional(),
  /** WEIGHT only. */
  weightKg: z.number().nullable().optional(),
  notes: z.string().max(HEALTH_NOTES_MAX).nullable().optional(),
  /** Never for WEIGHT; after `date`. */
  nextDueAt: isoDateSchema.nullable().optional(),
});
export type CreateHealthEntryBody = z.infer<typeof createHealthEntryBodySchema>;

/** `PATCH`: the type never changes (delete and create another entry instead). */
export const updateHealthEntryBodySchema = createHealthEntryBodySchema
  .omit({ type: true })
  .extend({ date: isoDateSchema.optional() });
export type UpdateHealthEntryBody = z.infer<typeof updateHealthEntryBodySchema>;

export const healthEntrySchema = z.object({
  id: z.uuid(),
  animalId: z.uuid(),
  type: z.enum(HEALTH_ENTRY_TYPES),
  date: isoDateSchema,
  /** Null only for WEIGHT. */
  title: z.string().nullable(),
  weightKg: z.number().nullable(),
  notes: z.string().nullable(),
  nextDueAt: isoDateSchema.nullable(),
  /**
   * True when the entry has a `nextDueAt` and is the latest of its series (same animal, type
   * and normalised title — one series per type for internal deworming): the next one is still to do.
   */
  pending: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type HealthEntry = z.infer<typeof healthEntrySchema>;

export const healthEntryPageSchema = cursorPageSchema(healthEntrySchema);
export type HealthEntryPage = z.infer<typeof healthEntryPageSchema>;

export const upcomingHealthItemSchema = healthEntrySchema.extend({
  animal: z.object({
    id: z.uuid(),
    name: z.string(),
    species: z.enum(SPECIES),
    photo: photoSchema.nullable(),
  }),
});
export type UpcomingHealthItem = z.infer<typeof upcomingHealthItemSchema>;

export const upcomingHealthPageSchema = cursorPageSchema(upcomingHealthItemSchema);
export type UpcomingHealthPage = z.infer<typeof upcomingHealthPageSchema>;

export const HEALTH_REMINDER_MILESTONES = ['EARLY', 'DUE'] as const;
export type HealthReminderMilestone = (typeof HEALTH_REMINDER_MILESTONES)[number];

/** Payload of a `HEALTH_REMINDER` notification: dates, not sentences (text built when shown). */
export const healthReminderPayloadSchema = z.object({
  animalId: z.uuid(),
  animalName: z.string(),
  items: z
    .array(
      z.object({
        entryId: z.uuid(),
        type: z.enum(HEALTH_ENTRY_TYPES).exclude(['WEIGHT']),
        title: z.string(),
        dueOn: isoDateSchema,
        milestone: z.enum(HEALTH_REMINDER_MILESTONES),
      }),
    )
    .min(1),
  moreCount: z.number().int().min(0),
});
export type HealthReminderPayload = z.infer<typeof healthReminderPayloadSchema>;

export const HEALTH_ERROR_CODES = {
  HEALTH_ENTRY_NOT_FOUND: 'HEALTH_ENTRY_NOT_FOUND',
  /** 422 when the animal already has HEALTH_MAX_ENTRIES_PER_ANIMAL entries. */
  HEALTH_ENTRY_LIMIT: 'HEALTH_ENTRY_LIMIT',
} as const;
