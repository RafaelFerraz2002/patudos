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
      // Verified organizations: the blue of the "Verificado" seal.
      return colors.verified;
  }
}
