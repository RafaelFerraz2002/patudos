import { Ionicons } from '@expo/vector-icons';
import { type Alert } from '@patudos/shared';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatRelativeTime } from '@/features/posts/time';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';
import { AlertStatusBadge } from './AlertStatusBadge';

const THUMB = 72;

interface Props {
  alert: Alert;
  onPress: () => void;
  /** Shows `distanceKm` (nearby lists). */
  showDistance?: boolean;
}

/** Row used by every alert list: photo, name, status, last seen and (optionally) distance. */
export function AlertCard({ alert, onPress, showDistance }: Props) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const photo = alert.photos[0];
  const when = formatRelativeTime(alert.lastSeenAt, new Date(), i18n.language, t);
  const distance =
    showDistance && alert.distanceKm !== undefined
      ? t('alerts.detail.distance', { km: formatKm(alert.distanceKm, i18n.language) })
      : null;
  const species = t(`animals.species.${alert.animal.species}`);
  const lastSeen = `${t('alerts.detail.lastSeen')}: ${when}`;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[
        alert.animal.name,
        t(`alerts.status.${alert.status}`),
        species,
        lastSeen,
        distance,
      ]
        .filter(Boolean)
        .join(', ')}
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
      {photo ? (
        <Image
          source={{ uri: photo.thumb.url }}
          style={[styles.thumb, { backgroundColor: colors.border }]}
          contentFit="cover"
          accessibilityElementsHidden
        />
      ) : (
        <View style={[styles.thumb, styles.placeholder, { backgroundColor: colors.background }]}>
          <Ionicons name="paw" size={28} color={colors.muted} accessibilityElementsHidden />
        </View>
      )}
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
            {alert.animal.name}
          </Text>
          <AlertStatusBadge status={alert.status} />
        </View>
        <Text style={[styles.meta, { color: colors.muted }]} numberOfLines={1}>
          {species}
        </Text>
        <Text style={[styles.meta, { color: colors.muted }]} numberOfLines={1}>
          {lastSeen}
        </Text>
        {distance ? (
          <Text style={[styles.meta, { color: colors.text }]} numberOfLines={1}>
            {distance}
          </Text>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.muted} accessibilityElementsHidden />
    </Pressable>
  );
}

/** "1,2" (locale decimal separator, at most one decimal). */
export function formatKm(km: number, locale: string): string {
  const value = Math.max(0, Math.round(km * 10) / 10);
  try {
    return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value);
  } catch {
    return String(value);
  }
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.sm + 2,
    borderWidth: 1,
    borderRadius: radius.md,
    minHeight: MIN_TOUCH,
  },
  thumb: { width: THUMB, height: THUMB, borderRadius: radius.sm },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, gap: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  name: { fontSize: 17, fontWeight: '700', flexShrink: 1 },
  meta: { fontSize: 14 },
});
