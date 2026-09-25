import {
  ANIMAL_MAX_PHOTOS,
  type BIRTH_PRECISION,
  type Color,
  type CreateAnimalBody,
  createAnimalBodySchema,
  type Photo,
  type PublicAnimal,
  type Sex,
  type Size,
  type Species,
  updateAnimalBodySchema,
} from '@patudos/shared';
import { type ZodError } from 'zod';

export type BirthPrecision = (typeof BIRTH_PRECISION)[number];
export type NeuteredChoice = 'yes' | 'no' | 'unknown';

export const MAX_COLORS = 4;
/** Oldest plausible birth year the form accepts. */
export const MIN_BIRTH_YEAR = 1980;

export interface AnimalFormValues {
  name: string;
  species: Species;
  breedId: number | null;
  sex: Sex;
  /** 4-digit year as typed; '' = unknown. */
  birthYear: string;
  /** '1'..'12' or '' = unknown month. */
  birthMonth: string;
  size: Size;
  colors: Color[];
  distinctiveMarks: string;
  neutered: NeuteredChoice;
  microchip: string;
  /** Uploaded, processed photos in display order. */
  photos: Photo[];
}

export type FormField =
  Exclude<keyof AnimalFormValues, 'photos'> | 'photoIds' | 'birthDate' | 'birthPrecision';

/** Field → i18n key suffix under `animals.form.errors`. */
export type FieldErrors = Partial<Record<FormField, FormField>>;

export function emptyForm(): AnimalFormValues {
  return {
    name: '',
    species: 'DOG',
    breedId: null,
    sex: 'UNKNOWN',
    birthYear: '',
    birthMonth: '',
    size: 'MEDIUM',
    colors: [],
    distinctiveMarks: '',
    neutered: 'unknown',
    microchip: '',
    photos: [],
  };
}

/** Animal DTO (public or owner view) → editable form values. */
export function animalToForm(
  animal: PublicAnimal & { microchip?: string | null },
): AnimalFormValues {
  const birth = birthToForm(animal.birthDate, animal.birthPrecision);
  return {
    name: animal.name,
    species: animal.species,
    breedId: animal.breed?.id ?? null,
    sex: animal.sex,
    birthYear: birth.birthYear,
    birthMonth: birth.birthMonth,
    size: animal.size,
    colors: [...animal.colors],
    distinctiveMarks: animal.distinctiveMarks ?? '',
    neutered: animal.neutered === null ? 'unknown' : animal.neutered ? 'yes' : 'no',
    microchip: animal.microchip ?? '',
    photos: [...animal.photos],
  };
}

export function birthToForm(
  birthDate: string | null,
  precision: BirthPrecision | null,
): Pick<AnimalFormValues, 'birthYear' | 'birthMonth'> {
  if (!birthDate || !precision) return { birthYear: '', birthMonth: '' };
  const [year, month] = birthDate.split('-');
  if (!year) return { birthYear: '', birthMonth: '' };
  return {
    birthYear: year,
    birthMonth: precision === 'YEAR' || !month ? '' : String(Number(month)),
  };
}

/** Year (+ optional month) → ISO date + precision. Empty year → both null. */
export function birthFromForm(
  birthYear: string,
  birthMonth: string,
): Pick<CreateAnimalBody, 'birthDate' | 'birthPrecision'> {
  const year = birthYear.trim();
  if (!year) return { birthDate: null, birthPrecision: null };
  const month = birthMonth.trim();
  if (!month) return { birthDate: `${year}-01-01`, birthPrecision: 'YEAR' };
  return { birthDate: `${year}-${month.padStart(2, '0')}-01`, birthPrecision: 'MONTH' };
}

export function neuteredFromChoice(choice: NeuteredChoice): boolean | null {
  return choice === 'unknown' ? null : choice === 'yes';
}

/** Adds or removes a colour, never exceeding MAX_COLORS. */
export function toggleColor(colors: Color[], color: Color): Color[] {
  if (colors.includes(color)) return colors.filter((c) => c !== color);
  if (colors.length >= MAX_COLORS) return colors;
  return [...colors, color];
}

/** Pure transform to the API body shape (unvalidated; run validateForm before submitting). */
export function formToBody(values: AnimalFormValues): CreateAnimalBody {
  const microchip = values.microchip.replace(/\s+/g, '');
  const marks = values.distinctiveMarks.trim();
  return {
    name: values.name.trim(),
    species: values.species,
    breedId: values.species === 'OTHER' ? null : values.breedId,
    sex: values.sex,
    ...birthFromForm(values.birthYear, values.birthMonth),
    size: values.size,
    colors: values.colors.slice(0, MAX_COLORS),
    distinctiveMarks: marks ? marks : null,
    neutered: neuteredFromChoice(values.neutered),
    microchip: microchip ? microchip : null,
    photoIds: values.photos.slice(0, ANIMAL_MAX_PHOTOS).map((p) => p.id),
  };
}

const FIELD_NAMES: readonly FormField[] = [
  'name',
  'species',
  'breedId',
  'sex',
  'birthYear',
  'birthMonth',
  'birthDate',
  'birthPrecision',
  'size',
  'colors',
  'distinctiveMarks',
  'neutered',
  'microchip',
  'photoIds',
];

function isFormField(value: unknown): value is FormField {
  return typeof value === 'string' && (FIELD_NAMES as readonly string[]).includes(value);
}

/** Maps zod issues (or API `details: [{ field }]`) onto form fields. */
export function issuesToFieldErrors(issues: { path?: unknown[]; field?: string }[]): FieldErrors {
  const errors: FieldErrors = {};
  for (const issue of issues) {
    const raw = issue.field ?? issue.path?.[0];
    if (!isFormField(raw)) continue;
    const field: FormField = raw === 'birthDate' || raw === 'birthPrecision' ? 'birthYear' : raw;
    errors[field] ??= field;
  }
  return errors;
}

export type ValidationResult =
  { ok: true; body: CreateAnimalBody } | { ok: false; errors: FieldErrors };

/** Validates the birth fields (they are not 1:1 with the API) and then the API schema. */
export function validateForm(
  values: AnimalFormValues,
  options: { mode: 'create' | 'edit'; now?: Date } = { mode: 'create' },
): ValidationResult {
  const errors: FieldErrors = {};
  const now = options.now ?? new Date();
  const year = values.birthYear.trim();
  const month = values.birthMonth.trim();
  const yearNumber = Number(year);
  const monthNumber = Number(month);

  if (year) {
    if (!/^\d{4}$/.test(year) || yearNumber < MIN_BIRTH_YEAR || yearNumber > now.getFullYear()) {
      errors.birthYear = 'birthYear';
    }
  } else if (month) {
    errors.birthYear = 'birthYear';
  }
  if (month) {
    const future = yearNumber === now.getFullYear() && monthNumber > now.getMonth() + 1;
    if (!/^\d{1,2}$/.test(month) || monthNumber < 1 || monthNumber > 12 || future) {
      errors.birthMonth = 'birthMonth';
    }
  }

  const body = formToBody(values);
  const schema = options.mode === 'create' ? createAnimalBodySchema : updateAnimalBodySchema;
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    Object.assign(errors, issuesToFieldErrors((parsed.error as ZodError).issues));
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, body };
}
