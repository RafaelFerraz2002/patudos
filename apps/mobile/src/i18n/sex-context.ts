import { type Sex } from '@patudos/shared';

/**
 * i18next `context` for copy about an animal: `t(key, { context: sexContext(sex) })` picks
 * `key_female` ("Desaparecida", "Se a vires") for females and falls back to the base key
 * (masculine, the generic form in pt-PT) otherwise; `_male` only where the base is neutral.
 */
export function sexContext(sex: Sex | null | undefined): 'male' | 'female' | undefined {
  if (sex === 'FEMALE') return 'female';
  if (sex === 'MALE') return 'male';
  return undefined;
}
