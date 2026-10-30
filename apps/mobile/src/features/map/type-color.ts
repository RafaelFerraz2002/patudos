import { type MapItemType } from '@patudos/shared';
import { type ThemeColors } from '@/theme';

/** Marker and filter-chip colour per item type ("Desaparecido" is red everywhere). */
export function typeColor(type: MapItemType, colors: ThemeColors): string {
  switch (type) {
    case 'ALERT':
      return colors.danger;
    case 'FOUND':
      return colors.success;
    case 'SIGHTING':
      return colors.muted;
    case 'ORG':
      // Interim until the `verified` token of the organizations app slice (spec §8).
      return colors.primary;
  }
}
