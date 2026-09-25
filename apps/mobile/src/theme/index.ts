import { useColorScheme } from 'react-native';

type ColorToken =
  | 'background'
  | 'surface'
  | 'text'
  | 'muted'
  | 'primary'
  | 'onPrimary'
  | 'danger'
  | 'success'
  | 'border'
  | 'tabInactive';

// All text/background pairs meet WCAG AA (≥ 4.5:1).
const light: Record<ColorToken, string> = {
  background: '#FFF7ED',
  surface: '#FFFFFF',
  text: '#2B2118',
  muted: '#6B5D52',
  primary: '#C2410C',
  onPrimary: '#FFFFFF',
  danger: '#B91C1C',
  success: '#15803D',
  border: '#EADFD5',
  tabInactive: '#7C6A5D',
};

const dark: typeof light = {
  background: '#1A1411',
  surface: '#241C17',
  text: '#F6ECE4',
  muted: '#C4B3A6',
  primary: '#FB923C',
  onPrimary: '#1A1411',
  danger: '#FCA5A5',
  success: '#86EFAC',
  border: '#3A2F28',
  tabInactive: '#A8968A',
};

export type ThemeColors = typeof light;

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;
export const radius = { sm: 8, md: 14, lg: 20 } as const;
/** Minimum touch target size (points). */
export const MIN_TOUCH = 44;

export function useTheme() {
  const scheme = useColorScheme();
  return { colors: scheme === 'dark' ? dark : light, scheme: scheme ?? 'light', spacing, radius };
}
