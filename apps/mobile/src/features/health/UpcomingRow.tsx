import { Ionicons } from '@expo/vector-icons';
import { dueStatus, type HealthEntry, type UpcomingHealthItem } from '@patudos/shared';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { formatCalendarDate } from '@/lib/format';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';
import { dueLabel, HEALTH_TYPE_ICON } from './labels';

interface Props {
  item: UpcomingHealthItem;
  /** The phone's day (`YYYY-MM-DD`). */
  today: string;
  /** Lists of every animal name the animal; its own "Saúde" tab does not. */
  showAnimal?: boolean;
  /** The animal has an ACTIVE alert: no reminder will come for it (decision 175). */
  paused?: boolean;
  onOpen: (item: HealthEntry) => void;
  onMarkDone: (item: HealthEntry) => void;
}

/**
 * One pending care item: when it is due in words ("Em atraso há 3 dias", "Hoje", "Daqui a 5
 * dias") and the date. Overdue gets the danger outline and text and the words — never colour
 * alone; today gets the primary outline. "Registar como feito" opens a prefilled form.
 */
export function UpcomingRow({
  item,
  today,
  showAnimal = false,
  paused = false,
  onOpen,
  onMarkDone,
}: Props) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const nextDueAt = item.nextDueAt as string;
  const status = dueStatus(nextDueAt, today);
  const when = dueLabel(nextDueAt, today, t);
  const date = formatCalendarDate(nextDueAt, i18n.language);
  const type = t(`health.type.${item.type}`);
  const title = item.title ?? type;
  const accent =
    status === 'OVERDUE' ? colors.danger : status === 'TODAY' ? colors.primary : colors.border;
  const whenColor =
    status === 'OVERDUE' ? colors.danger : status === 'TODAY' ? colors.primary : colors.text;
  const itemText = `${type} (${title})`;
  const base = showAnimal
    ? t('health.upcoming.rowA11y', {
        animal: item.animal.name,
        item: itemText,
        when: `${when}, ${date}`,
      })
    : `${itemText}, ${when}, ${date}`;
  const pausedText = paused ? t('health.upcoming.pausedRow') : null;
  const a11y = pausedText ? `${base}. ${pausedText}` : base;

  return (
    <View
      testID={`health-upcoming-${item.id}`}
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: accent,
          borderWidth: status === 'OVERDUE' || status === 'TODAY' ? 2 : 1,
        },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={a11y}
        onPress={() => onOpen(item)}
        style={({ pressed }) => [styles.main, { opacity: pressed ? 0.8 : 1 }]}
      >
        <Ionicons
          name={status === 'OVERDUE' ? 'alert-circle-outline' : HEALTH_TYPE_ICON[item.type]}
          size={24}
          color={status === 'OVERDUE' ? colors.danger : colors.primary}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
        <View style={styles.text}>
          {showAnimal ? (
            <Text style={[styles.animal, { color: colors.muted }]} numberOfLines={1}>
              {item.animal.name}
            </Text>
          ) : null}
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>
            {title}
          </Text>
          <Text style={[styles.meta, { color: colors.muted }]}>{`${type} · ${date}`}</Text>
          <Text style={[styles.when, { color: whenColor }]}>{when}</Text>
          {pausedText ? (
            <View style={styles.paused} testID={`health-upcoming-paused-${item.id}`}>
              <Ionicons
                name="notifications-off-outline"
                size={16}
                color={colors.muted}
                accessibilityElementsHidden
                importantForAccessibility="no"
              />
              <Text style={[styles.meta, styles.pausedText, { color: colors.muted }]}>
                {pausedText}
              </Text>
            </View>
          ) : null}
        </View>
      </Pressable>
      <Button
        testID={`health-done-${item.id}`}
        label={t('health.upcoming.markDone')}
        accessibilityLabel={t('health.upcoming.markDoneA11y', { title })}
        variant="secondary"
        onPress={() => onMarkDone(item)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.md, padding: spacing.sm + 4, gap: spacing.sm },
  main: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm + 4,
    minHeight: MIN_TOUCH,
  },
  text: { flex: 1, gap: 2 },
  animal: { fontSize: 13, fontWeight: '600' },
  title: { fontSize: 16, fontWeight: '700' },
  meta: { fontSize: 14, lineHeight: 20 },
  when: { fontSize: 15, fontWeight: '700' },
  paused: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  pausedText: { flex: 1 },
});
