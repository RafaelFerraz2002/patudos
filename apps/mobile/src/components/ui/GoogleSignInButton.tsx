import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { MIN_TOUCH, useTheme } from '@/theme';

// Google's Android button height, above the app's touch target.
const HEIGHT = Math.max(48, MIN_TOUCH);
// The official "G" from Google's sign-in branding assets, 20 pt at @1x/@2x/@3x.
const googleG = require('../../../assets/images/google-g.png') as number;

interface Props {
  /** Visible text and screen-reader name: only "Continuar com o Google" (Google's approved text). */
  label: string;
  onPress?: () => void;
  loading?: boolean;
  disabled?: boolean;
  /** E2E selector (Maestro flows in .maestro/). */
  testID?: string;
}

/**
 * "Continuar com o Google" drawn by us within Google's branding guidelines (decision 248): the
 * official full-colour "G" (never recoloured), Google's light/dark colours, 12 / 10 / 12 margins,
 * 48 pt tall and full width, pill-shaped, label 14/20 medium (Google's Android spec; review
 * DES-7). Only for signing in — the account deletion uses a danger `Button`. The free package's native button
 * shows the system's "Sign in" text at fixed sizes, so it is not used.
 */
export function GoogleSignInButton({
  label,
  onPress,
  loading,
  disabled,
  testID = 'google-sign-in',
}: Props) {
  const { colors } = useTheme();
  const inactive = disabled || loading;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor: colors.googleButtonBackground,
          borderColor: colors.googleButtonBorder,
          opacity: inactive ? 0.6 : pressed ? 0.85 : 1,
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={colors.googleButtonText} />
      ) : (
        <View style={styles.content}>
          <Image
            source={googleG}
            style={styles.logo}
            accessibilityElementsHidden
            importantForAccessibility="no"
          />
          <Text style={[styles.label, { color: colors.googleButtonText }]} numberOfLines={2}>
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: HEIGHT,
    alignSelf: 'stretch',
    paddingLeft: 12,
    paddingRight: 12,
    borderRadius: HEIGHT / 2,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // 12 before the logo, 10 between the logo and the text, 12 after the text (Google's spacing).
  content: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  logo: { width: 20, height: 20 },
  label: { fontSize: 14, lineHeight: 20, fontWeight: '500', flexShrink: 1, textAlign: 'center' },
});
