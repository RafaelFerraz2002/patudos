import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { radius, spacing, useTheme } from '@/theme';
import { type ApproxLocation } from './use-location';

interface Props {
  location: ApproxLocation;
  /** Shown while `idle` (the first explanation) — defaults to the feed copy. */
  idleBody?: string;
  /** Card title (except when no fix is available) — defaults to the feed copy. */
  title?: string;
  onDismiss?: () => void;
}

/**
 * Inline explanation shown before (and instead of) the system location prompt. It covers every
 * non-granted status: first explanation, re-ask after a denial, blocked, and no fix available.
 */
export function LocationCard({ location, idleBody, title: titleProp, onDismiss }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { status } = location;

  if (status === 'granted') return null;

  const body =
    status === 'idle'
      ? (idleBody ?? t('social.feed.location.body'))
      : status === 'explain' || status === 'denied'
        ? t('social.feed.location.deniedBody')
        : status === 'blocked'
          ? t('social.feed.location.blockedBody')
          : status === 'unavailable'
            ? t('social.feed.location.unavailableBody')
            : t('social.feed.location.locating');
  const title =
    status === 'unavailable'
      ? t('social.feed.location.unavailableTitle')
      : (titleProp ?? t('social.feed.location.title'));

  const primaryLabel =
    status === 'blocked'
      ? t('social.feed.location.openSettings')
      : status === 'explain'
        ? t('social.feed.location.continue')
        : status === 'unavailable' || status === 'denied'
          ? t('common.retry')
          : t('social.feed.location.allow');
  const onPrimary = () => {
    if (status === 'blocked' || status === 'explain') void location.confirm();
    else void location.request();
  };

  return (
    <View
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
      accessibilityRole={status === 'unavailable' ? 'alert' : undefined}
      accessibilityLiveRegion="polite"
    >
      <View style={styles.titleRow}>
        <Ionicons
          name={status === 'unavailable' ? 'alert-circle-outline' : 'navigate-circle-outline'}
          size={26}
          color={status === 'unavailable' ? colors.danger : colors.primary}
          accessibilityElementsHidden
        />
        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
          {title}
        </Text>
      </View>
      <Text style={[styles.body, { color: colors.muted }]}>{body}</Text>
      {status === 'locating' ? (
        <ActivityIndicator color={colors.primary} accessibilityLabel={body} />
      ) : (
        <View style={styles.actions}>
          {onDismiss ? (
            <Button
              label={t('common.cancel')}
              variant="secondary"
              onPress={onDismiss}
              style={styles.flex}
            />
          ) : null}
          <Button label={primaryLabel} onPress={onPrimary} style={styles.flex} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    margin: spacing.md,
    padding: spacing.md,
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.lg,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { fontSize: 17, fontWeight: '700', flex: 1 },
  body: { fontSize: 15, lineHeight: 22 },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  flex: { flex: 1 },
});
