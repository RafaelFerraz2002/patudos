import { type MapItemType } from '@patudos/shared';
import { type ThemeColors } from '@/theme';

/** Marker/legend colour per item type. */
export function typeColor(type: MapItemType, colors: ThemeColors): string {
  switch (type) {
    case 'ALERT':
      return colors.primary;
    case 'FOUND':
      return colors.success;
    case 'SIGHTING':
      return colors.muted;
  }
}
