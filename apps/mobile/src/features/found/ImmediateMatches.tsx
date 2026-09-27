import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { MatchCard } from '@/features/matches/MatchCard';
import { flattenMatches } from '@/features/matches/queries';
import { radius, spacing, useTheme } from '@/theme';
import { useFoundMatches } from './queries';

interface Props {
  reportId: string;
  /** Long-press on a card (dismiss sheet), owned by the screen. */
  onLongPress: (matchId: string) => void;
}

/**
 * Shown on top of a report right after it was created: the alerts it already matches (seeded
 * in the cache by useCreateFoundReport), each opening the alert.
 */
export function ImmediateMatches({ reportId, onLongPress }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const query = useFoundMatches(reportId);
  const matches = flattenMatches(query.data);

  if (query.isPending) {
    return <ActivityIndicator color={colors.primary} accessibilityLabel={t('common.loading')} />;
  }
  if (matches.length === 0) {
    return (
      <View
        testID="immediate-matches-none"
        style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.border }]}
      >
        <Text style={[styles.body, { color: colors.text }]} accessibilityLiveRegion="polite">
          {t('matches.immediateNone')}
        </Text>
      </View>
    );
  }
  return (
    <View testID="immediate-matches" style={styles.list}>
      <Text
        style={[styles.title, { color: colors.text }]}
        accessibilityRole="header"
        accessibilityLiveRegion="polite"
      >
        {t('matches.immediateTitle', { count: matches.length })}
      </Text>
      <Text style={[styles.body, { color: colors.muted }]}>{t('matches.immediateHint')}</Text>
      {matches.map((match) => (
        <MatchCard
          key={match.id}
          match={match}
          variant="alert"
          onPress={() => router.push({ pathname: '/alerts/[id]', params: { id: match.alertId } })}
          onLongPress={() => onLongPress(match.id)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  box: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md },
  title: { fontSize: 18, fontWeight: '700' },
  body: { fontSize: 15, lineHeight: 21 },
});
