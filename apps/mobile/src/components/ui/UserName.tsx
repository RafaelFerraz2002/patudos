import { type PublicUser } from '@patudos/shared';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, type TextStyle, View } from 'react-native';
import { MIN_TOUCH, spacing, useTheme } from '@/theme';
import { VerifiedBadge } from './VerifiedBadge';

type NamedUser = Pick<PublicUser, 'displayName' | 'org'>;

interface Props {
  /** null = deleted account: `fallback` is shown instead. */
  user: NamedUser | null;
  fallback?: string;
  /** Text style of the name (size, weight, colour). */
  style?: TextStyle;
  numberOfLines?: number;
  /**
   * Tapping an organization's name opens its profile. Pass false where the name sits inside
   * another button (a conversation row), so the row keeps one action.
   */
  linkToOrg?: boolean;
  /** Wraps the name in a sentence ("Registado por {{name}}"); the seal follows the sentence. */
  format?: (name: string) => string;
  testID?: string;
}

/**
 * Someone's public name. A verified organization (`user.org`) gets the "Verificado" seal and,
 * by default, links to its profile.
 */
export function UserName({
  user,
  fallback = '',
  style,
  numberOfLines = 1,
  linkToOrg = true,
  format,
  testID,
}: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const rawName = user?.displayName ?? fallback;
  const name = format ? format(rawName) : rawName;
  const org = user?.org ?? null;
  const text = (
    <Text
      style={[styles.name, { color: colors.text }, style]}
      numberOfLines={numberOfLines}
      testID={testID}
    >
      {name}
    </Text>
  );
  if (!org) return text;

  const content = (
    <>
      {text}
      <VerifiedBadge variant="compact" size={style?.fontSize ? style.fontSize - 1 : undefined} />
    </>
  );
  if (!linkToOrg) return <View style={styles.row}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${name}, ${t('org.badge.a11y')}`}
      accessibilityHint={t('org.profile.openHint')}
      // A name is shorter than a touch target: grow the hit area vertically.
      hitSlop={{ top: HIT, bottom: HIT }}
      onPress={() =>
        router.push({ pathname: '/organizations/[slug]', params: { slug: org.publicSlug } })
      }
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]}
    >
      {content}
    </Pressable>
  );
}

const HIT = Math.max(0, (MIN_TOUCH - 20) / 2);

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexShrink: 1 },
  name: { fontSize: 15, fontWeight: '600', flexShrink: 1 },
});
