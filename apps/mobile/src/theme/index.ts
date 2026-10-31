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
  | 'borderStrong'
  | 'tabInactive'
  | 'verified'
  | 'googleButtonBackground'
  | 'googleButtonBorder'
  | 'googleButtonText';

// All text/background pairs meet WCAG AA (≥ 4.5:1). `border` is for separators and cards only;
// control outlines (fields, chips, secondary buttons, the off switch track) use `borderStrong`,
// which meets the 3:1 non-text contrast of WCAG 1.4.11 against `surface` and `background`
// (light 3.58:1 / 3.38:1, dark 3.93:1 / 4.27:1 — checked in theme.test.ts). `verified` (blue) is
// the "Verificado" badge and the organization pins and filter; it is text-grade (AA) on both.
// `googleButton*` are not Patudos colours: Google's sign-in branding guidelines fix them for the
// "Continuar com o Google" button (light/dark theme, decision 248) — never use them elsewhere.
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
  borderStrong: '#968476',
  tabInactive: '#7C6A5D',
  verified: '#1D4ED8',
  googleButtonBackground: '#FFFFFF',
  googleButtonBorder: '#747775',
  googleButtonText: '#1F1F1F',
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
  borderStrong: '#8A7769',
  tabInactive: '#A8968A',
  verified: '#93C5FD',
  googleButtonBackground: '#131314',
  googleButtonBorder: '#8E918F',
  googleButtonText: '#E3E3E3',
};

export type ThemeColors = typeof light;

/** Both palettes (tests check their contrast). */
export const palettes = { light, dark } as const;

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;
export const radius = { sm: 8, md: 14, lg: 20 } as const;
/** Minimum touch target size (points). */
export const MIN_TOUCH = 44;

export function useTheme() {
  const scheme = useColorScheme();
  return { colors: scheme === 'dark' ? dark : light, scheme: scheme ?? 'light', spacing, radius };
}
