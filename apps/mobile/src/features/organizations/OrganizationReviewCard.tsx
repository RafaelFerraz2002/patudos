import { Ionicons } from '@expo/vector-icons';
import { type AdminOrganization } from '@patudos/shared';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatDateTime } from '@/features/alerts/DateTimeField';
import { Avatar } from '@/features/profile/Avatar';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';

interface Props {
  org: AdminOrganization;
  onPress: () => void;
}

/** One request in the admin queue: name, type, address, who asked and when. */
export function OrganizationReviewCard({ org, onPress }: Props) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const kind = t(`org.kind.${org.kind}`);
  const requestedBy = t('org.admin.requestedBy', { name: org.requester.displayName });
  const submittedAt = t('org.admin.submittedAt', {
    date: formatDateTime(org.submittedAt, i18n.language),
  });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[org.name, kind, org.addressText, requestedBy, submittedAt].join(', ')}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <Avatar name={org.name} photo={org.logo} size={48} accessibilityLabel={org.name} />
      <View style={styles.body}>
        <Text style={[styles.name, { color: colors.text }]} numberOfLines={2}>
          {org.name}
        </Text>
        <Text style={[styles.meta, { color: colors.text }]}>{kind}</Text>
        <Text style={[styles.meta, { color: colors.muted }]} numberOfLines={1}>
          {org.addressText}
        </Text>
        <Text style={[styles.meta, { color: colors.muted }]} numberOfLines={1}>
          {requestedBy}
        </Text>
        <Text style={[styles.meta, { color: colors.muted }]} numberOfLines={1}>
          {submittedAt}
        </Text>
        {org.requester.status === 'SUSPENDED' ? (
          <Text style={[styles.meta, { color: colors.danger }]}>{t('org.admin.suspended')}</Text>
        ) : null}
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
    borderWidth: 1,
    borderRadius: radius.md,
  },
  body: { flex: 1, gap: 2 },
  name: { fontSize: 17, fontWeight: '700' },
  meta: { fontSize: 14 },
});
