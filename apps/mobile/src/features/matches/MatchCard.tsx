import { Ionicons } from '@expo/vector-icons';
import { type Match, type Photo } from '@patudos/shared';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatKm } from '@/lib/format';
import { formatRelativeTime } from '@/features/posts/time';
import { Button } from '@/components/ui/Button';
import { MIN_TOUCH, radius, spacing, type ThemeColors, useTheme } from '@/theme';

const THUMB = 80;

interface Props {
  match: Match;
  /**
   * Which side of the match is embedded: `found` (an alert's matches embed the found report)
   * or `alert` (a found report's matches embed the alert).
   */
  variant?: 'found' | 'alert';
  /** Opens the other record ("Ver", or a tap on the card). */
  onPress: () => void;
  /** "Não é este" (button, long-press or accessibility action): the screen confirms it. */
  onDismiss: () => void;
}

/** Far away or long after the loss: shown muted so it never reads like "cores iguais". */
const WEAK_DISTANCE_KM = 5;
const WEAK_DAYS = 7;

export function isWeakReason(reason: Match['reasons'][number]): boolean {
  const value = (key: string) => Number(reason.params?.[key]);
  if (reason.code === 'DISTANCE') return value('km') > WEAK_DISTANCE_KM;
  if (reason.code === 'TIME') return value('days') > WEAK_DAYS;
  return false;
}

/** Score badge: >= 85 % success, 60–84 % primary, below that muted. */
function scoreColor(score: number, colors: ThemeColors): string {
  if (score >= 85) return colors.success;
  if (score >= 60) return colors.primary;
  return colors.muted;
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
    // "1 dia depois" / "2 dias depois": i18next picks the plural form from `count`.
    if (reason.code === 'TIME') params.count = Number(params.days);
    return t(`matches.reasons.${reason.code}`, params);
  });
}

/**
 * One match with its score and why. `found`: a found report that may be my missing animal
 * (photo, species, when, custody). `alert`: a missing-animal alert that may be the animal I
 * found (photo, name, species, last seen).
 */
export function MatchCard({ match, variant = 'found', onPress, onDismiss }: Props) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const now = new Date();
  const score = t('matches.score', { score: match.score });
  const reasons = matchReasonLabels(match, t, i18n.language);

  let photo: Photo | undefined;
  let title: string | null = null;
  let meta: string[] = [];
  let locationHint: string | null = null;
  if (variant === 'alert') {
    const alert = match.alert;
    photo = alert?.photos[0];
    title = alert?.animal.name ?? null;
    meta = alert
      ? [
          t(`animals.species.${alert.animal.species}`),
          formatRelativeTime(alert.lastSeenAt, now, i18n.language, t),
        ]
      : [];
  } else {
    const report = match.foundReport;
    photo = report?.photos[0];
    title = report ? t(`animals.species.${report.species}`) : null;
    meta = report
      ? [
          formatRelativeTime(report.foundAt, now, i18n.language, t),
          t(`found.form.custody${report.custody}`),
        ]
      : [];
    // The owner gets the exact point only after the finder replies in the chat (PLAN §2).
    if (report?.approximate) locationHint = t('found.detail.exactAfterChat');
  }

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Pressable
        testID="match-card-open"
        accessibilityRole="button"
        accessibilityLabel={[score, title, ...meta, ...reasons, locationHint]
          .filter(Boolean)
          .join(', ')}
        accessibilityHint={t(
          variant === 'alert' ? 'matches.actionsHintAlert' : 'matches.actionsHint',
        )}
        accessibilityActions={[{ name: 'dismiss', label: t('matches.dismiss') }]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'dismiss') onDismiss();
        }}
        onPress={onPress}
        onLongPress={onDismiss}
        style={({ pressed }) => [styles.open, { opacity: pressed ? 0.85 : 1 }]}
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
            <View
              style={[styles.thumb, styles.placeholder, { backgroundColor: colors.background }]}
            >
              <Ionicons name="paw" size={28} color={colors.muted} accessibilityElementsHidden />
            </View>
          )}
          <View style={styles.body}>
            <View
              testID="match-score"
              style={[styles.score, { backgroundColor: scoreColor(match.score, colors) }]}
            >
              <Text style={[styles.scoreText, { color: colors.surface }]}>{score}</Text>
            </View>
            {title ? <Text style={[styles.title, { color: colors.text }]}>{title}</Text> : null}
            {meta.length > 0 ? (
              <Text style={[styles.meta, { color: colors.muted }]}>{meta.join(' · ')}</Text>
            ) : null}
          </View>
          <Ionicons
            name="chevron-forward"
            size={22}
            color={colors.muted}
            accessibilityElementsHidden
          />
        </View>
        {reasons.length > 0 ? (
          <View style={styles.reasons}>
            {reasons.map((label, index) => {
              const reason = match.reasons[index];
              const weak = reason ? isWeakReason(reason) : false;
              return (
                <View
                  key={`${reason?.code ?? index}`}
                  style={[
                    styles.reason,
                    {
                      borderColor: weak ? colors.border : colors.borderStrong,
                      backgroundColor: colors.background,
                    },
                  ]}
                >
                  <Text style={[styles.reasonText, { color: weak ? colors.muted : colors.text }]}>
                    {label}
                  </Text>
                </View>
              );
            })}
          </View>
        ) : null}
        {locationHint ? (
          <Text style={[styles.meta, { color: colors.muted }]}>{locationHint}</Text>
        ) : null}
      </Pressable>
      <View style={styles.actions}>
        <Button label={t('matches.view')} onPress={onPress} style={styles.action} />
        <Button
          label={t('matches.dismiss')}
          variant="secondary"
          onPress={onDismiss}
          style={styles.action}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.sm + 2,
    gap: spacing.sm,
  },
  open: { gap: spacing.sm, minHeight: MIN_TOUCH },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  action: { flexGrow: 1, flexBasis: 140 },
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
