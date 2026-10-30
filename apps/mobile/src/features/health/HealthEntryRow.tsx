import { Ionicons } from '@expo/vector-icons';
import { dueStatus, type HealthEntry } from '@patudos/shared';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatCalendarDate } from '@/lib/format';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';
import { dueLabel, entryHeadline, HEALTH_TYPE_ICON } from './labels';

interface Props {
  entry: HealthEntry;
  /** The phone's day (`YYYY-MM-DD`). */
  today: string;
  onPress: () => void;
}

/** One line of the history: type icon, title (or weight), type · date, and the next one while pending. */
export function HealthEntryRow({ entry, today, onPress }: Props) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const type = t(`health.type.${entry.type}`);
  const headline = entryHeadline(entry, t, i18n.language);
  const date = formatCalendarDate(entry.date, i18n.language);
  const next = entry.pending && entry.nextDueAt ? entry.nextDueAt : null;
  const nextDate = next ? formatCalendarDate(next, i18n.language) : '';
  const overdue = next !== null && dueStatus(next, today) === 'OVERDUE';

  return (
    <Pressable
      testID={`health-entry-${entry.id}`}
      accessibilityRole="button"
      accessibilityLabel={
        // The red "Em atraso há N dias" is read too: this label replaces the texts below.
        next && overdue
          ? t('health.list.rowNextOverdueA11y', {
              type,
              title: headline,
              date,
              next: nextDate,
              when: dueLabel(next, today, t),
            })
          : next
            ? t('health.list.rowNextA11y', { type, title: headline, date, next: nextDate })
            : t('health.list.rowA11y', { type, title: headline, date })
      }
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <View style={[styles.icon, { borderColor: colors.border }]}>
        <Ionicons
          name={HEALTH_TYPE_ICON[entry.type]}
          size={22}
          color={colors.primary}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
      </View>
      <View style={styles.text}>
        <Text style={[styles.headline, { color: colors.text }]} numberOfLines={2}>
          {headline}
        </Text>
        <Text style={[styles.meta, { color: colors.muted }]}>{`${type} · ${date}`}</Text>
        {next ? (
          <View style={styles.nextLine}>
            <Text style={[styles.meta, { color: colors.text }]}>
              {t('health.list.next', { date: nextDate })}
            </Text>
            {overdue ? (
              <Text style={[styles.meta, styles.overdue, { color: colors.danger }]}>
                {dueLabel(next, today, t)}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.muted} accessibilityElementsHidden />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 4,
    minHeight: MIN_TOUCH + 12,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    borderWidth: 1,
    borderRadius: radius.md,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, gap: 2 },
  headline: { fontSize: 16, fontWeight: '700' },
  meta: { fontSize: 14, lineHeight: 20 },
  nextLine: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.sm },
  overdue: { fontWeight: '700' },
});
