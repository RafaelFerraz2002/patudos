import { useTheme } from '@/theme';

/**
 * Header and content options shared by every Stack (root, alerts, found, chat, auth), so the
 * title weight, header colour and background never depend on which stack a screen is in (DES-15).
 */
export function useStackScreenOptions() {
  const { colors } = useTheme();
  return {
    headerStyle: { backgroundColor: colors.surface },
    headerTintColor: colors.text,
    headerTitleStyle: { fontWeight: '700' as const },
    headerBackButtonDisplayMode: 'minimal' as const,
    contentStyle: { backgroundColor: colors.background },
  };
}
