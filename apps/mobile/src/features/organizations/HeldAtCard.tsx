import { Ionicons } from '@expo/vector-icons';
import { type OrgRef } from '@patudos/shared';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { VerifiedBadge } from '@/components/ui/VerifiedBadge';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';

interface Props {
  org: OrgRef;
}

/**
 * "Está em <organização>": the animal was taken in by a verified organization (`heldAt`).
 * Opens the organization's profile, where its address, phone and hours are.
 */
export function HeldAtCard({ org }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  return (
    <Pressable
      testID="held-at-card"
      accessibilityRole="link"
      accessibilityLabel={t('org.heldAtA11y', { name: org.name })}
      onPress={() =>
        router.push({ pathname: '/organizations/[slug]', params: { slug: org.publicSlug } })
      }
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.verified,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <Ionicons name="home-outline" size={24} color={colors.verified} accessibilityElementsHidden />
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>
            {t('org.heldAt', { name: org.name })}
          </Text>
          <VerifiedBadge variant="compact" />
        </View>
        <Text style={[styles.kind, { color: colors.muted }]}>{t(`org.kind.${org.kind}`)}</Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.muted} accessibilityElementsHidden />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    minHeight: MIN_TOUCH,
    borderWidth: 1.5,
    borderRadius: radius.md,
  },
  body: { flex: 1, gap: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  title: { fontSize: 16, fontWeight: '700', flexShrink: 1 },
  kind: { fontSize: 14 },
});
