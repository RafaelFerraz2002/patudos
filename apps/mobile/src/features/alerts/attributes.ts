import { type Alert } from '@patudos/shared';
import { breedName } from '@/features/animals/labels';

type T = (key: string) => string;

/**
 * "Cão · Cão de Água Português · Médio · Preto, Branco · Macho" — the same order as the web alert
 * page (`animalAttributes` in apps/web); no breed and an unknown sex are left out.
 */
export function alertAnimalAttributes(
  animal: Pick<Alert['animal'], 'species' | 'breed' | 'size' | 'colors' | 'sex'>,
  t: T,
  language: string,
): string {
  return [
    t(`animals.species.${animal.species}`),
    animal.breed ? breedName(animal.breed, language) : null,
    t(`animals.size.${animal.size}`),
    animal.colors.map((c) => t(`animals.colors.${c}`)).join(', '),
    animal.sex === 'UNKNOWN' ? null : t(`animals.sex.${animal.sex}`),
  ]
    .filter(Boolean)
    .join(' · ');
}
