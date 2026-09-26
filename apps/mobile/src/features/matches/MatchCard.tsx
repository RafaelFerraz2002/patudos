import { Ionicons } from '@expo/vector-icons';
import { type Match } from '@patudos/shared';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatKm } from '@/features/alerts/AlertCard';
import { formatRelativeTime } from '@/features/posts/time';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';

const THUMB = 80;

interface Props {
  match: Match;
  onPress: () => void;
  onLongPress: () => void;
}

/** Translated reason chips (`matches.reasons.<code>` with the API params; km localised). */
export function matchReasonLabels(
  match: Pick<Match, 'reasons'>,
  t: (key: string, options?: Record<string, unknown>) => string,
  locale: string,
): string[] {
  return match.reasons.map((reason) => {
    const params: Record<string, unknown> = { ...reason.params };
    const km = typeof params.km === 'string' ? Number(params.km) : params.km;
    if (typeof km === 'number' && Number.isFinite(km)) params.km = formatKm(km, locale);
    return t(`matches.reasons.${reason.code}`, params);
  });
}

/** A found report that may be my missing animal: score, why, photo, when and custody. */
export function MatchCard({ match, onPress, onLongPress }: Props) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const report = match.foundReport;
  const photo = report?.photos[0];
  const score = t('matches.score', { score: match.score });
  const reasons = matchReasonLabels(match, t, i18n.language);
  const when = report ? formatRelativeTime(report.foundAt, new Date(), i18n.language, t) : null;
  const custody = report ? t(`found.form.custody${report.custody}`) : null;
  const species = report ? t(`animals.species.${report.species}`) : null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[score, species, when, custody, ...reasons].filter(Boolean).join(', ')}
      accessibilityHint={t('matches.actionsHint')}
      accessibilityActions={[{ name: 'dismiss', label: t('matches.dismiss') }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'dismiss') onLongPress();
      }}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <View style={styles.top}>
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
          <View style={[styles.score, { backgroundColor: colors.primary }]}>
            <Text style={[styles.scoreText, { color: colors.onPrimary }]}>{score}</Text>
          </View>
          {species ? <Text style={[styles.title, { color: colors.text }]}>{species}</Text> : null}
          {when || custody ? (
            <Text style={[styles.meta, { color: colors.muted }]}>
              {[when, custody].filter(Boolean).join(' · ')}
            </Text>
          ) : null}
        </View>
      </View>
      {reasons.length > 0 ? (
        <View style={styles.reasons}>
          {reasons.map((label, index) => (
            <View
              key={`${match.reasons[index]?.code ?? index}`}
              style={[
                styles.reason,
                { borderColor: colors.border, backgroundColor: colors.background },
              ]}
            >
              <Text style={[styles.reasonText, { color: colors.text }]}>{label}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.sm + 2,
    gap: spacing.sm,
    minHeight: MIN_TOUCH,
  },
  top: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  thumb: { width: THUMB, height: THUMB, borderRadius: radius.sm },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, gap: spacing.xs },
  score: {
    alignSelf: 'flex-start',
    borderRadius: radius.lg,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 2,
  },
  scoreText: { fontSize: 13, fontWeight: '800' },
  title: { fontSize: 16, fontWeight: '700' },
  meta: { fontSize: 14 },
  reasons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs + 2 },
  reason: {
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
  },
  reasonText: { fontSize: 13 },
});
