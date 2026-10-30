import { Ionicons } from '@expo/vector-icons';
import { dueStatus, localTodayIso } from '@patudos/shared';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { TextLink } from '@/components/ui/TextLink';
import { formatCalendarDate } from '@/lib/format';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';
import { dueLabel, HEALTH_TYPE_ICON } from './labels';
import { useUpcomingHealth } from './queries';

const CARD_MAX = 3;

/**
 * Profile: up to 3 care items that are overdue, due today or within 30 days, and "Ver todos".
 * Nothing that close → no card (the full list stays reachable from each animal's "Saúde" tab).
 */
export function UpcomingCareCard() {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const upcoming = useUpcomingHealth();
  const today = localTodayIso(new Date());
  const items = (upcoming.data?.pages[0]?.items ?? [])
    .filter((i) => i.nextDueAt && dueStatus(i.nextDueAt, today) !== 'LATER')
    .slice(0, CARD_MAX);
  if (items.length === 0) return null;

  return (
    <View
      testID="profile-upcoming-care"
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
        {t('health.upcoming.cardTitle')}
      </Text>
      {items.map((item) => {
        const next = item.nextDueAt as string;
        const overdue = dueStatus(next, today) === 'OVERDUE';
        const type = t(`health.type.${item.type}`);
        const title = item.title ?? type;
        const when = dueLabel(next, today, t);
        const date = formatCalendarDate(next, i18n.language);
        return (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityLabel={t('health.upcoming.rowA11y', {
              animal: item.animal.name,
              item: `${type} (${title})`,
              when: `${when}, ${date}`,
            })}
            onPress={() =>
              router.push({
                pathname: '/animals/[id]',
                params: { id: item.animalId, tab: 'health' },
              })
            }
            style={({ pressed }) => [styles.row, { opacity: pressed ? 0.8 : 1 }]}
          >
            <Ionicons
              name={overdue ? 'alert-circle-outline' : HEALTH_TYPE_ICON[item.type]}
              size={22}
              color={overdue ? colors.danger : colors.primary}
              accessibilityElementsHidden
              importantForAccessibility="no"
            />
            <View style={styles.text}>
              <Text style={[styles.itemTitle, { color: colors.text }]} numberOfLines={1}>
                {title}
              </Text>
              <Text style={[styles.meta, { color: colors.muted }]} numberOfLines={1}>
                {item.animal.name}
              </Text>
            </View>
            <Text
              style={[
                styles.when,
                { color: overdue ? colors.danger : colors.text },
                overdue && styles.whenStrong,
              ]}
            >
              {when}
            </Text>
          </Pressable>
        );
      })}
      <TextLink
        testID="profile-upcoming-care-all"
        label={t('health.upcoming.seeAll')}
        onPress={() => router.push('/health/upcoming')}
        style={styles.seeAll}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.lg, padding: spacing.md, gap: spacing.xs },
  title: { fontSize: 18, fontWeight: '700', marginBottom: spacing.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 4,
    minHeight: MIN_TOUCH + 4,
  },
  text: { flex: 1 },
  itemTitle: { fontSize: 16, fontWeight: '600' },
  meta: { fontSize: 13 },
  when: { fontSize: 14, textAlign: 'right', maxWidth: '45%' },
  whenStrong: { fontWeight: '700' },
  // TextLink pads its text: line it up with the title and the icons.
  seeAll: { alignSelf: 'flex-start', marginLeft: -spacing.sm },
});
