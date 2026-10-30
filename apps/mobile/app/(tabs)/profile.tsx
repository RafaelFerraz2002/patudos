import { type PrivateUser } from '@patudos/shared';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSession } from '@/auth/session-store';
import { useMe } from '@/auth/use-me';
import { Button } from '@/components/ui/Button';
import { LegalLinks } from '@/components/ui/LegalLinks';
import { Notice } from '@/components/ui/Notice';
import { Screen } from '@/components/ui/Screen';
import { StateView } from '@/components/ui/StateView';
import { MyAnimalsSection } from '@/features/animals/MyAnimalsSection';
import { UserName } from '@/components/ui/UserName';
import { errorMessageKey } from '@/features/auth/error-message';
import { UpcomingCareCard } from '@/features/health/UpcomingCareCard';
import { useMyOrganization, usePendingOrganizationsCount } from '@/features/organizations/queries';
import { ActionRow } from '@/features/profile/ActionRow';
import { Avatar } from '@/features/profile/Avatar';
import { exportErrorKey, useExportData } from '@/features/profile/use-export-data';
import { usePendingOutboxGuard } from '@/features/profile/use-pending-outbox-guard';
import { useEndSession } from '@/features/profile/use-profile-mutations';
import { legalUrl, openLegal } from '@/lib/legal-links';
import { radius, spacing, useTheme } from '@/theme';

export default function ProfileScreen() {
  const status = useSession((s) => s.status);
  if (status === 'loading') return <LoadingProfile />;
  if (status === 'signedOut') return <SignedOutProfile />;
  return <SignedInProfile />;
}

function LoadingProfile() {
  const { t } = useTranslation();
  return (
    <Screen>
      <StateView kind="loading" title={t('common.loading')} />
    </Screen>
  );
}

function SignedOutProfile() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <Screen>
      <StateView
        kind="empty"
        title={t('profile.emptyTitle')}
        body={t('profile.emptyBody')}
        icon="person-circle-outline"
      />
      <View style={styles.ctaGroup}>
        <Button label={t('auth.profile.signIn')} onPress={() => router.push('/(auth)/login')} />
        <Button
          label={t('auth.profile.register')}
          variant="secondary"
          onPress={() => router.push('/(auth)/register')}
        />
        {/* Reachable without an account (the Play reviewer opens the app signed out). */}
        <LegalLinks />
      </View>
    </Screen>
  );
}

function SignedInProfile() {
  const { t } = useTranslation();
  const sessionUser = useSession((s) => s.user);
  const me = useMe();
  const user = me.data ?? sessionUser;

  if (!user) {
    return (
      <Screen>
        {me.isError ? (
          <StateView
            kind="error"
            title={t('auth.profile.loadErrorTitle')}
            body={t(errorMessageKey(me.error))}
            actionLabel={t('common.retry')}
            onAction={() => void me.refetch()}
          />
        ) : (
          <StateView kind="loading" title={t('common.loading')} />
        )}
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content}>
        <ProfileHeader user={user} />
        <MyAnimalsSection />
        <UpcomingCareCard />
        <ProfileActions user={user} />
      </ScrollView>
    </Screen>
  );
}

function ProfileHeader({ user }: { user: PrivateUser }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Avatar
        name={user.displayName}
        photo={user.avatar}
        accessibilityLabel={t('auth.profile.avatar', { name: user.displayName })}
      />
      <View style={styles.identity}>
        {/* The personal name (R3): the seal belongs to the organization, shown below. */}
        <UserName
          user={{ displayName: user.displayName, org: null }}
          style={styles.name}
          numberOfLines={2}
        />
        <Text style={[styles.email, { color: colors.muted }]} numberOfLines={1}>
          {user.email}
        </Text>
      </View>
    </View>
  );
}

/**
 * Personal account: "Sou uma associação, abrigo, veterinário ou canil" (the request form).
 * Organization (any state): "A minha organização · <estado>" (the status screen).
 */
function OrganizationEntry({ user }: { user: PrivateUser }) {
  const { t } = useTranslation();
  const router = useRouter();
  const isOrg = user.accountType === 'ORGANIZATION';
  // Personal accounts have none: skip the 404.
  const mine = useMyOrganization(isOrg);
  if (!isOrg) {
    return (
      <ActionRow
        icon="business-outline"
        label={t('org.entry.request')}
        onPress={() => router.push('/profile/organization/edit')}
      />
    );
  }
  const status = mine.data?.verificationStatus;
  return (
    <ActionRow
      icon="business-outline"
      label={
        status
          ? t('org.entry.mineStatus', { status: t(`org.status.${status}`) })
          : t('org.entry.mine')
      }
      onPress={() => router.push('/profile/organization')}
    />
  );
}

function OrganizationQueueEntry() {
  const { t } = useTranslation();
  const router = useRouter();
  const pending = usePendingOrganizationsCount(true);
  return (
    <ActionRow
      icon="business-outline"
      label={
        pending.data
          ? t('org.entry.adminQueueCount', { count: pending.data })
          : t('org.entry.adminQueue')
      }
      onPress={() => router.push('/admin/organizations')}
    />
  );
}

/** "Política de privacidade" · "Termos de utilização" (web pages; hidden without a web origin). */
function LegalRows() {
  const { t } = useTranslation();
  if (!legalUrl('privacy')) return null;
  return (
    <>
      <ActionRow
        testID="profile-privacy"
        icon="shield-outline"
        trailingIcon="open-outline"
        label={t('legal.privacy')}
        accessibilityHint={t('legal.opensBrowser')}
        onPress={() => void openLegal('privacy')}
      />
      <ActionRow
        testID="profile-terms"
        icon="document-text-outline"
        trailingIcon="open-outline"
        label={t('legal.terms')}
        accessibilityHint={t('legal.opensBrowser')}
        onPress={() => void openLegal('terms')}
      />
    </>
  );
}

function ProfileActions({ user }: { user: PrivateUser }) {
  const isAdmin = user.role === 'ADMIN';
  const { t } = useTranslation();
  const router = useRouter();
  const endSession = useEndSession();
  const outboxGuard = usePendingOutboxGuard();
  const exportData = useExportData();

  return (
    <View style={styles.actions}>
      {exportData.error ? <Notice kind="error" text={t(exportErrorKey(exportData.error))} /> : null}
      <ActionRow
        icon="create-outline"
        label={t('auth.profile.edit')}
        onPress={() => router.push('/profile/edit')}
      />
      <ActionRow
        icon="chatbubbles-outline"
        label={t('chat.title')}
        onPress={() => router.push('/chat')}
      />
      <ActionRow
        icon="notifications-outline"
        label={t('notifications.title')}
        onPress={() => router.push('/notifications')}
      />
      <ActionRow
        icon="locate-outline"
        label={t('zone.title')}
        onPress={() => router.push('/profile/alert-zone')}
      />
      {/* Always reachable: the profile card only shows when something is due within 30 days. */}
      <ActionRow
        icon="medkit-outline"
        label={t('health.upcoming.title')}
        onPress={() => router.push('/health/upcoming')}
      />
      <OrganizationEntry user={user} />
      <ActionRow
        icon="download-outline"
        label={exportData.isPending ? t('auth.profile.exporting') : t('auth.profile.export')}
        loading={exportData.isPending}
        onPress={() => exportData.mutate(t('auth.profile.exportTitle'))}
      />
      <ActionRow
        icon="ban-outline"
        label={t('moderation.blocks.title')}
        onPress={() => router.push('/profile/blocks')}
      />
      <LegalRows />
      {isAdmin ? (
        <ActionRow
          testID="admin-stats"
          icon="stats-chart-outline"
          label={t('moderation.stats.entry')}
          onPress={() => router.push('/admin/stats')}
        />
      ) : null}
      {isAdmin ? (
        <ActionRow
          icon="shield-checkmark-outline"
          label={t('moderation.admin.title')}
          onPress={() => router.push('/admin/reports')}
        />
      ) : null}
      {isAdmin ? <OrganizationQueueEntry /> : null}
      <ActionRow
        icon="log-out-outline"
        label={t('auth.profile.signOut')}
        onPress={() => outboxGuard.guard(() => void endSession())}
      />
      {/* Set apart from "Terminar sessão": deleting the account is irreversible. */}
      <View style={styles.danger} />
      <ActionRow
        icon="trash-outline"
        tone="danger"
        label={t('auth.profile.deleteAccount')}
        onPress={() => router.push('/profile/delete-account')}
      />
      {outboxGuard.sheet}
    </View>
  );
}

const styles = StyleSheet.create({
  ctaGroup: { padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.sm },
  content: { padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.lg },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderWidth: 1,
    borderRadius: radius.lg,
  },
  identity: { flex: 1, gap: spacing.xs },
  name: { fontSize: 20, fontWeight: '700' },
  email: { fontSize: 14 },
  actions: { gap: spacing.sm },
  danger: { height: spacing.md },
});
