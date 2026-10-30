import { type MapStyleElement } from 'react-native-maps';
import { useTheme } from '@/theme';

/**
 * Google Maps "night" style tuned to the dark palette (background #1A1411, muted #C4B3A6), so a
 * map never shows up as a bright rectangle inside a dark screen (DES-18). Light uses the default.
 */
export const DARK_MAP_STYLE: MapStyleElement[] = [
  { elementType: 'geometry', stylers: [{ color: '#241C17' }] },
  { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#C4B3A6' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#1A1411' }] },
  { featureType: 'administrative', elementType: 'geometry', stylers: [{ color: '#5A4A3F' }] },
  { featureType: 'poi', elementType: 'geometry', stylers: [{ color: '#2E241E' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#22301F' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#3A2F28' }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#1A1411' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#5A4A3F' }] },
  { featureType: 'transit', elementType: 'geometry', stylers: [{ color: '#2E241E' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0F1A22' }] },
  { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#7C8C99' }] },
];

/** `customMapStyle` for every MapView: the night style in dark mode, Google's default in light. */
export function useMapStyle(): MapStyleElement[] | undefined {
  const { scheme } = useTheme();
  return scheme === 'dark' ? DARK_MAP_STYLE : undefined;
}
