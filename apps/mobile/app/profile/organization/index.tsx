import { type OwnOrganization } from '@patudos/shared';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { ActionSheet } from '@/components/ui/ActionSheet';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { Screen } from '@/components/ui/Screen';
import { StateView } from '@/components/ui/StateView';
import { VerifiedBadge } from '@/components/ui/VerifiedBadge';
import { formatDateTime } from '@/features/alerts/DateTimeField';
import { useDeleteOrganization, useMyOrganization } from '@/features/organizations/queries';
import { Avatar } from '@/features/profile/Avatar';
import { radius, spacing, useTheme } from '@/theme';

/** "A minha organização": the request's state and what can be done in it. */
export default function MyOrganizationScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { notice } = useLocalSearchParams<{ notice?: string }>();
  const mine = useMyOrganization();

  return (
    <>
      <Stack.Screen options={{ title: t('org.statusScreen.title') }} />
      <Screen>
        {mine.isPending ? (
          <StateView kind="loading" title={t('common.loading')} />
        ) : mine.isError ? (
          <StateView
            kind="error"
            title={t('org.statusScreen.loadError')}
            actionLabel={t('common.retry')}
            onAction={() => void mine.refetch()}
          />
        ) : mine.data === null ? (
          <StateView
            kind="empty"
            icon="business-outline"
            title={t('org.entry.request')}
            body={t('org.form.intro')}
            actionLabel={t('org.form.titleNew')}
            onAction={() => router.replace('/profile/organization/edit')}
          />
        ) : (
          <OrganizationStatus org={mine.data} submitted={notice === 'submitted'} />
        )}
      </Screen>
    </>
  );
}

function OrganizationStatus({ org, submitted }: { org: OwnOrganization; submitted: boolean }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const remove = useDeleteOrganization();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const status = org.verificationStatus;
  const verified = status === 'VERIFIED';

  const edit = () => router.push('/profile/organization/edit');
  const share = () =>
    void Share.share({
      message: t('org.statusScreen.shareMessage', { name: org.name, url: org.shareUrl }),
    });
  const withdraw = () =>
    remove.mutate(undefined, {
      onSuccess: () => {
        setConfirming(false);
        router.back();
      },
      onError: () => {
        setConfirming(false);
        setError(t('org.statusScreen.withdrawError'));
      },
    });

  const tint = verified ? colors.verified : status === 'REJECTED' ? colors.danger : colors.muted;

  return (
    <ScrollView contentContainerStyle={styles.content}>
      {submitted && status === 'PENDING' ? (
        <Notice kind="success" text={t('org.form.submitted')} />
      ) : null}

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Avatar
          name={org.name}
          photo={org.logo}
          size={56}
          accessibilityLabel={t('org.profile.logoA11y', { name: org.name })}
        />
        <View style={styles.identity}>
          <Text style={[styles.name, { color: colors.text }]} accessibilityRole="header">
            {org.name}
          </Text>
          <Text style={[styles.muted, { color: colors.muted }]}>{t(`org.kind.${org.kind}`)}</Text>
          {verified ? (
            <VerifiedBadge variant="full" />
          ) : (
            <View style={[styles.pill, { borderColor: tint }]} testID="org-status-pill">
              <Text style={[styles.pillText, { color: tint }]}>{t(`org.status.${status}`)}</Text>
            </View>
          )}
        </View>
      </View>

      <View
        style={[styles.state, { backgroundColor: colors.surface, borderColor: tint }]}
        accessibilityLiveRegion="polite"
      >
        <Text style={[styles.stateTitle, { color: colors.text }]}>
          {status === 'PENDING'
            ? t('org.statusScreen.pendingTitle')
            : status === 'REJECTED'
              ? t('org.statusScreen.rejectedTitle')
              : t('org.statusScreen.verifiedTitle')}
        </Text>
        {status === 'REJECTED' && org.rejectionReason ? (
          <Text style={[styles.body, { color: colors.text }]}>
            {t('org.statusScreen.rejectedReason', { reason: org.rejectionReason })}
          </Text>
        ) : null}
        <Text style={[styles.body, { color: colors.muted }]}>
          {status === 'PENDING'
            ? t('org.statusScreen.pendingBody')
            : status === 'REJECTED'
              ? t('org.statusScreen.rejectedBody')
              : t('org.statusScreen.verifiedBody')}
        </Text>
        {status === 'PENDING' ? (
          <Text style={[styles.muted, { color: colors.muted }]}>
            {t('org.statusScreen.submittedAt', {
              date: formatDateTime(org.submittedAt, i18n.language),
            })}
          </Text>
        ) : null}
      </View>

      {error ? <Notice kind="error" text={error} /> : null}

      <View style={styles.actions}>
        {status === 'REJECTED' ? (
          <Button testID="org-resubmit" label={t('org.statusScreen.resubmit')} onPress={edit} />
        ) : null}
        {verified ? (
          <>
            <Button
              testID="org-view-profile"
              label={t('org.statusScreen.viewProfile')}
              onPress={() =>
                router.push({
                  pathname: '/organizations/[slug]',
                  params: { slug: org.publicSlug },
                })
              }
            />
            <Button
              testID="org-share"
              label={t('org.statusScreen.sharePage')}
              variant="secondary"
              onPress={share}
            />
          </>
        ) : null}
        {status !== 'REJECTED' ? (
          <Button
            testID="org-edit"
            label={t('org.statusScreen.edit')}
            variant="secondary"
            onPress={edit}
          />
        ) : null}
        <View style={styles.spacer} />
        <Button
          testID="org-withdraw"
          label={verified ? t('org.statusScreen.leave') : t('org.statusScreen.withdraw')}
          variant="danger"
          onPress={() => setConfirming(true)}
        />
      </View>

      <ActionSheet
        visible={confirming}
        onClose={() => (remove.isPending ? undefined : setConfirming(false))}
        title={
          verified
            ? t('org.statusScreen.leaveConfirmTitle')
            : t('org.statusScreen.withdrawConfirmTitle')
        }
        message={
          verified
            ? t('org.statusScreen.leaveConfirmBody')
            : t('org.statusScreen.withdrawConfirmBody')
        }
        cancelLabel={t('common.cancel')}
        actions={[
          {
            key: 'confirm',
            testID: 'org-withdraw-confirm',
            label: verified ? t('org.statusScreen.leave') : t('org.statusScreen.withdraw'),
            icon: 'trash-outline',
            destructive: true,
            loading: remove.isPending,
            onPress: withdraw,
          },
        ]}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.md },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderWidth: 1,
    borderRadius: radius.lg,
  },
  identity: { flex: 1, gap: spacing.xs, alignItems: 'flex-start' },
  name: { fontSize: 19, fontWeight: '800' },
  muted: { fontSize: 14 },
  pill: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderWidth: 1,
    borderRadius: radius.lg,
  },
  pillText: { fontSize: 13, fontWeight: '700' },
  state: { gap: spacing.sm, padding: spacing.md, borderWidth: 1.5, borderRadius: radius.md },
  stateTitle: { fontSize: 17, fontWeight: '800' },
  body: { fontSize: 15, lineHeight: 21 },
  actions: { gap: spacing.sm },
  spacer: { height: spacing.md },
});
