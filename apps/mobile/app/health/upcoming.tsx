import { type HealthEntry, localTodayIso } from '@patudos/shared';
import { Stack, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSession } from '@/auth/session-store';
import { useMe } from '@/auth/use-me';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { Screen } from '@/components/ui/Screen';
import { StateView } from '@/components/ui/StateView';
import { Toggle } from '@/components/ui/Toggle';
import { useMyAlerts } from '@/features/alerts/queries';
import { groupUpcoming } from '@/features/health/labels';
import { useSetHealthReminders, useUpcomingHealth } from '@/features/health/queries';
import { UpcomingRow } from '@/features/health/UpcomingRow';
import { usePushPermission } from '@/notifications/use-push-permission';
import { radius, spacing, useTheme } from '@/theme';

/**
 * "Próximos cuidados": the "Lembretes de saúde" switch (R7) and every pending entry of all my
 * animals, grouped as overdue, today, the next 30 days and later.
 */
export default function UpcomingCareScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const status = useSession((s) => s.status);

  return (
    <>
      <Stack.Screen options={{ title: t('health.upcoming.title') }} />
      <Screen>
        {status === 'signedOut' ? (
          <StateView
            kind="empty"
            icon="person-circle-outline"
            title={t('profile.emptyTitle')}
            actionLabel={t('auth.profile.signIn')}
            onAction={() => router.push('/(auth)/login')}
          />
        ) : (
          <ScrollView contentContainerStyle={styles.content} testID="health-upcoming">
            <RemindersSwitch />
            <UpcomingList />
          </ScrollView>
        )}
      </Screen>
    </>
  );
}

/** The switch, and — while it is on but the phone blocks notifications — how to get the pushes. */
function RemindersSwitch() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const sessionUser = useSession((s) => s.user);
  const me = useMe();
  const setReminders = useSetHealthReminders();
  const push = usePushPermission();
  const on = (me.data ?? sessionUser)?.healthReminders ?? true;
  const pushOff = on && push.state !== 'loading' && push.state !== 'granted';
  const blocked = push.state === 'blocked';

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.switchRow}>
        <View style={styles.switchText}>
          <Text style={[styles.switchLabel, { color: colors.text }]}>
            {t('health.upcoming.remindersToggle')}
          </Text>
          <Text style={[styles.hint, { color: colors.muted }]}>
            {t('health.upcoming.remindersHint')}
          </Text>
        </View>
        <Toggle
          testID="health-reminders-toggle"
          value={on}
          onValueChange={(value) => setReminders.mutate(value)}
          disabled={setReminders.isPending}
          accessibilityLabel={t('health.upcoming.remindersToggle')}
          accessibilityHint={t('health.upcoming.remindersHint')}
        />
      </View>
      {pushOff ? (
        <View testID="health-reminders-push-off" style={styles.pushOff}>
          <Text style={[styles.hint, { color: colors.text }]}>{t('health.upcoming.pushOff')}</Text>
          <Button
            testID="health-reminders-push-allow"
            label={t(blocked ? 'health.upcoming.openSettings' : 'health.upcoming.pushAllow')}
            variant="secondary"
            loading={push.asking}
            onPress={() => {
              if (blocked) void Linking.openSettings();
              else void push.allow();
            }}
          />
        </View>
      ) : null}
      {setReminders.isError ? (
        <Notice kind="error" text={t('health.upcoming.remindersError')} />
      ) : null}
    </View>
  );
}

function UpcomingList() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const upcoming = useUpcomingHealth();
  // Animals with an ACTIVE alert get no reminders (decision 175): their rows say so.
  const activeAlerts = useMyAlerts('ACTIVE');
  const lostAnimalIds = new Set((activeAlerts.data ?? []).map((a) => a.animal.id));
  const today = localTodayIso(new Date());
  const items = (upcoming.data?.pages ?? []).flatMap((p) => p.items);

  if (upcoming.isPending) return <StateView kind="loading" title={t('common.loading')} />;
  if (upcoming.isError) {
    return (
      <StateView
        kind="error"
        title={t('health.upcoming.loadError')}
        actionLabel={t('health.list.retry')}
        onAction={() => void upcoming.refetch()}
      />
    );
  }
  if (items.length === 0) {
    return (
      <StateView
        kind="empty"
        icon="calendar-outline"
        title={t('health.upcoming.empty')}
        body={t('health.upcoming.emptyBody')}
      />
    );
  }

  const open = (e: HealthEntry) =>
    router.push({
      pathname: '/animals/[id]/health/[entryId]',
      params: { id: e.animalId, entryId: e.id },
    });
  const markDone = (e: HealthEntry) =>
    router.push({ pathname: '/animals/[id]/health/new', params: { id: e.animalId, from: e.id } });

  return (
    <View style={styles.groups}>
      {groupUpcoming(items, today).map(({ group, items: groupItems }) => (
        <View key={group} style={styles.group}>
          <Text
            style={[
              styles.groupTitle,
              { color: group === 'overdue' ? colors.danger : colors.text },
            ]}
            accessibilityRole="header"
          >
            {t(`health.group.${group}`)}
          </Text>
          {groupItems.map((item) => (
            <UpcomingRow
              key={item.id}
              item={item}
              today={today}
              showAnimal
              paused={lostAnimalIds.has(item.animalId)}
              onOpen={open}
              onMarkDone={markDone}
            />
          ))}
        </View>
      ))}
      {upcoming.hasNextPage ? (
        <Button
          testID="health-upcoming-load-more"
          label={t('health.list.loadMore')}
          variant="secondary"
          loading={upcoming.isFetchingNextPage}
          onPress={() => void upcoming.fetchNextPage()}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, paddingBottom: spacing.xl * 2, gap: spacing.lg },
  card: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  switchText: { flex: 1, gap: 2 },
  switchLabel: { fontSize: 16, fontWeight: '600' },
  hint: { fontSize: 14, lineHeight: 20 },
  pushOff: { gap: spacing.sm },
  groups: { gap: spacing.lg },
  group: { gap: spacing.sm },
  groupTitle: { fontSize: 18, fontWeight: '700' },
});
