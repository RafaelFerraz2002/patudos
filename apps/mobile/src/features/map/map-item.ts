import { type MapItem } from '@patudos/shared';

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** Found reports have no name: they are titled by species. */
export function mapItemTitle(item: MapItem, t: Translate): string {
  return item.type === 'FOUND' ? t(`animals.species.${item.species}`) : item.title;
}
