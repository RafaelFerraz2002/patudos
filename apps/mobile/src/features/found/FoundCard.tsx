import { Ionicons } from '@expo/vector-icons';
import { type FoundReport } from '@patudos/shared';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { VerifiedBadge } from '@/components/ui/VerifiedBadge';
import { formatKm } from '@/lib/format';
import { formatRelativeTime } from '@/features/posts/time';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';
import { FoundStatusBadge } from './FoundStatusBadge';

const THUMB = 72;

interface Props {
  report: FoundReport;
  onPress: () => void;
  /** Shows `distanceKm` (nearby lists). */
  showDistance?: boolean;
  /** "Está em <organização>" (off in the organization's own list, where it is a given). */
  showHeldAt?: boolean;
}

/** Row used by every found-report list: photo, species, status, when/custody and distance. */
export function FoundCard({ report, onPress, showDistance, showHeldAt = true }: Props) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const photo = report.photos[0];
  const species = t(`animals.species.${report.species}`);
  const when = formatRelativeTime(report.foundAt, new Date(), i18n.language, t);
  const custody = t(`found.form.custody${report.custody}`);
  const colours = report.colors.map((c) => t(`animals.colors.${c}`)).join(', ');
  // Never on my own reports: an organization does not need to be told the animal is with it.
  const heldByOrg = Boolean(report.heldAt) && !report.isMine;
  const heldAt =
    showHeldAt && heldByOrg && report.heldAt ? t('org.heldAt', { name: report.heldAt.name }) : null;
  // The finder's own custody label ("Está comigo") is first person: in the organization's own
  // list, read by a visitor, it would point at the visitor. There the date alone says enough.
  const custodyLine = heldByOrg ? null : custody;
  const distance =
    showDistance && report.distanceKm !== undefined
      ? t('alerts.detail.distance', { km: formatKm(report.distanceKm, i18n.language) })
      : null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[
        species,
        t(`found.status.${report.status}`),
        colours,
        when,
        heldAt ? `${heldAt}, ${t('org.badge.a11y')}` : custodyLine,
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
            {species}
          </Text>
          <FoundStatusBadge status={report.status} />
        </View>
        <Text style={[styles.meta, { color: colors.muted }]} numberOfLines={1}>
          {colours}
        </Text>
        <Text style={[styles.meta, { color: colors.muted }]} numberOfLines={1}>
          {custodyLine ? [when, custodyLine].join(' · ') : when}
        </Text>
        {heldAt ? (
          <View style={styles.heldAt} testID="found-card-held-at">
            <Text style={[styles.heldAtText, { color: colors.verified }]} numberOfLines={1}>
              {heldAt}
            </Text>
            <VerifiedBadge variant="compact" size={14} />
          </View>
        ) : null}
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
  heldAt: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  heldAtText: { fontSize: 14, fontWeight: '600', flexShrink: 1 },
});
