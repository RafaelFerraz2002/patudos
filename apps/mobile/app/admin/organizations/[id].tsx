import { type AdminOrganization, ORG_REASON_MAX } from '@patudos/shared';
import { Stack, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { ActionSheet } from '@/components/ui/ActionSheet';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { Screen } from '@/components/ui/Screen';
import { StateView } from '@/components/ui/StateView';
import { TextArea } from '@/components/ui/TextArea';
import { VerifiedBadge } from '@/components/ui/VerifiedBadge';
import { AdminGate } from '@/features/admin/AdminGate';
import { formatDateTime } from '@/features/alerts/DateTimeField';
import { getErrorCode } from '@/features/auth/error-message';
import { StaticPointMap } from '@/features/found/StaticPointMap';
import {
  isOrgNotFound,
  useAdminOrganization,
  useReviewOrganization,
} from '@/features/organizations/queries';
import {
  type ReviewAction,
  reviewActions,
  reviewBody,
} from '@/features/organizations/review-actions';
import { Avatar } from '@/features/profile/Avatar';
import { formatPhone } from '@/lib/phone';
import { radius, spacing, useTheme } from '@/theme';

/** One organization request with every field (NIF and account email included) and the decision. */
export default function AdminOrganizationScreen() {
  const { t } = useTranslation();
  return (
    <>
      <Stack.Screen options={{ title: t('org.admin.title') }} />
      <Screen>
        <AdminGate>{(meId) => <AdminOrganizationLoader meId={meId} />}</AdminGate>
      </Screen>
    </>
  );
}

function AdminOrganizationLoader({ meId }: { meId: string }) {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const org = useAdminOrganization(id);
  if (org.isPending) return <StateView kind="loading" title={t('common.loading')} />;
  if (org.isError) {
    return isOrgNotFound(org.error) ? (
      <StateView kind="empty" icon="business-outline" title={t('org.profile.notFound')} />
    ) : (
      <StateView
        kind="error"
        title={t('org.admin.loadError')}
        actionLabel={t('common.retry')}
        onAction={() => void org.refetch()}
      />
    );
  }
  return <AdminOrganizationDetail org={org.data} meId={meId} />;
}

function AdminOrganizationDetail({ org, meId }: { org: AdminOrganization; meId: string }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const review = useReviewOrganization(org.id);
  const [pending, setPending] = useState<ReviewAction | null>(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const actions = reviewActions(org, meId);
  const own = org.requester.id === meId;
  const date = (iso: string) => formatDateTime(iso, i18n.language);

  const close = () => {
    if (review.isPending) return;
    setPending(null);
    setReasonError(null);
  };

  const confirm = () => {
    if (!pending) return;
    const body = reviewBody(pending, reason);
    if (!body) {
      setReasonError(t('org.admin.reasonRequired'));
      return;
    }
    review.mutate(body, {
      onSuccess: () => {
        setNotice({
          kind: 'success',
          text: t(pending === 'approve' ? 'org.admin.approved' : 'org.admin.rejected'),
        });
        setPending(null);
        setReason('');
      },
      onError: (err) => {
        const code = getErrorCode(err);
        setNotice({
          kind: 'error',
          text: code
            ? t(`errors.${code}`, { defaultValue: t('org.admin.actionError') })
            : t('org.admin.actionError'),
        });
        setPending(null);
      },
    });
  };

  const sheetTitle =
    pending === 'approve'
      ? t('org.admin.approveConfirmTitle', { name: org.name })
      : pending === 'revoke'
        ? t('org.admin.revokeConfirmTitle', { name: org.name })
        : t('org.admin.rejectConfirmTitle', { name: org.name });

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.identity}>
        <Avatar
          name={org.name}
          photo={org.logo}
          size={64}
          accessibilityLabel={t('org.profile.logoA11y', { name: org.name })}
        />
        <View style={styles.identityText}>
          <Text style={[styles.name, { color: colors.text }]} accessibilityRole="header">
            {org.name}
          </Text>
          <Text style={[styles.muted, { color: colors.muted }]}>
            {t(`org.kind.${org.kind}`)} · {t(`org.status.${org.verificationStatus}`)}
          </Text>
          {org.verificationStatus === 'VERIFIED' ? <VerifiedBadge variant="full" /> : null}
        </View>
      </View>

      {notice ? <Notice kind={notice.kind} text={notice.text} /> : null}
      {own ? <Notice kind="info" text={t('org.admin.ownOrganization')} /> : null}
      {org.verificationStatus === 'REJECTED' && org.rejectionReason ? (
        <Notice
          kind="info"
          text={t('org.statusScreen.rejectedReason', { reason: org.rejectionReason })}
        />
      ) : null}

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Field label={t('org.admin.requesterLabel')}>
          {org.requester.displayName}
          {org.requester.status === 'SUSPENDED' ? ` · ${t('org.admin.suspended')}` : ''}
        </Field>
        <Field label={t('org.admin.accountEmail')}>{org.requester.email}</Field>
        <Field label={t('org.admin.nif')}>{org.nif ?? t('org.admin.noNif')}</Field>
        <Field label={t('org.form.phone')}>{formatPhone(org.phone)}</Field>
        {org.website ? <Field label={t('org.form.website')}>{org.website}</Field> : null}
        {org.contactEmail ? (
          <Field label={t('org.form.contactEmail')}>{org.contactEmail}</Field>
        ) : null}
        {org.openingHours ? (
          <Field label={t('org.form.openingHours')}>{org.openingHours}</Field>
        ) : null}
        {org.description ? (
          <Field label={t('org.form.description')}>{org.description}</Field>
        ) : null}
        <Field label={t('org.form.address')}>{org.addressText}</Field>
        <Field label={t('org.admin.submittedLabel')}>{date(org.submittedAt)}</Field>
      </View>

      <StaticPointMap
        point={org.location}
        mapLabel={t('org.profile.mapLabel', { name: org.name })}
        markerLabel={org.name}
      />

      {actions.length > 0 ? (
        <View style={styles.actions}>
          {actions.includes('approve') ? (
            <Button
              testID="org-approve"
              label={t('org.admin.approve')}
              onPress={() => setPending('approve')}
            />
          ) : null}
          {actions.includes('reject') ? (
            <Button
              testID="org-reject"
              label={t('org.admin.reject')}
              variant="danger"
              onPress={() => setPending('reject')}
            />
          ) : null}
          {actions.includes('revoke') ? (
            <Button
              testID="org-revoke"
              label={t('org.admin.revoke')}
              variant="danger"
              onPress={() => setPending('revoke')}
            />
          ) : null}
        </View>
      ) : null}

      <ActionSheet
        visible={pending !== null}
        onClose={close}
        title={sheetTitle}
        message={
          pending === 'approve'
            ? t('org.admin.approveConfirmBody')
            : pending === 'revoke'
              ? t('org.admin.revokeConfirmBody')
              : undefined
        }
        cancelLabel={t('common.cancel')}
        actions={[
          {
            key: 'confirm',
            testID: 'org-review-confirm',
            label:
              pending === 'approve'
                ? t('org.admin.approve')
                : pending === 'revoke'
                  ? t('org.admin.revoke')
                  : t('org.admin.reject'),
            icon: pending === 'approve' ? 'checkmark-circle-outline' : 'close-circle-outline',
            destructive: pending !== 'approve',
            loading: review.isPending,
            onPress: confirm,
          },
        ]}
      >
        {pending && pending !== 'approve' ? (
          <TextArea
            testID="org-review-reason"
            label={t('org.admin.reason')}
            value={reason}
            onChangeText={(text) => {
              setReason(text);
              setReasonError(null);
            }}
            helper={t('org.admin.reasonHint')}
            error={reasonError}
            maxLength={ORG_REASON_MAX}
            counter={t('social.composer.counter', { count: reason.length, max: ORG_REASON_MAX })}
            minLines={3}
          />
        ) : null}
      </ActionSheet>
    </ScrollView>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View accessible style={styles.field}>
      <Text style={[styles.label, { color: colors.muted }]}>{label}</Text>
      <Text style={[styles.value, { color: colors.text }]}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.md },
  identity: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  identityText: { flex: 1, gap: spacing.xs, alignItems: 'flex-start' },
  name: { fontSize: 21, fontWeight: '800' },
  muted: { fontSize: 15 },
  card: { gap: spacing.sm, padding: spacing.md, borderWidth: 1, borderRadius: radius.md },
  field: { gap: 2 },
  label: { fontSize: 13, fontWeight: '600' },
  value: { fontSize: 16, lineHeight: 22 },
  actions: { gap: spacing.sm },
});
