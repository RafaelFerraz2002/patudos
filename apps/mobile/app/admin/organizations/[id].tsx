import { type AdminOrganization, ORG_REASON_MAX } from '@patudos/shared';
import { Stack, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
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
import { mailtoUrl, safeWebsite } from '@/features/organizations/links';
import { Avatar } from '@/features/profile/Avatar';
import { formatPhone, openPhoneCall } from '@/lib/phone';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';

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
  const website = safeWebsite(org.website);

  const scroll = useRef<ScrollView>(null);
  const openReason = (action: 'reject' | 'revoke') => {
    setNotice(null);
    setPending(action);
    // The panel replaces the buttons at the bottom: bring it into view.
    requestAnimationFrame(() => scroll.current?.scrollToEnd({ animated: true }));
  };

  const close = () => {
    if (review.isPending) return;
    setPending(null);
    setReasonError(null);
  };

  const confirm = () => {
    if (!pending) return;
    const body = reviewBody(pending, reason, org);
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
    // Android draws edge to edge here: the window does not shrink for the keyboard, so pad it.
    <KeyboardAvoidingView
      style={styles.fill}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 96 : 0}
    >
      <ScrollView
        ref={scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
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

        <View
          style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <Field label={t('org.admin.requesterLabel')}>
            {org.requester.displayName}
            {org.requester.status === 'SUSPENDED' ? ` · ${t('org.admin.suspended')}` : ''}
          </Field>
          <Field label={t('org.admin.accountEmail')}>{org.requester.email}</Field>
          <Field label={t('org.admin.accountCreated')}>{date(org.requester.createdAt)}</Field>
          <Field label={t('org.admin.nif')}>{org.nif ?? t('org.admin.noNif')}</Field>
          {/* Tappable so the admin can check them from here (call, open, write). */}
          <Field label={t('org.form.phone')} onPress={() => void openPhoneCall(org.phone, t)}>
            {formatPhone(org.phone)}
          </Field>
          {org.website ? (
            <Field
              label={t('org.form.website')}
              onPress={website ? () => void Linking.openURL(website) : undefined}
            >
              {org.website}
            </Field>
          ) : null}
          {org.contactEmail ? (
            <Field
              label={t('org.form.contactEmail')}
              onPress={() => void Linking.openURL(mailtoUrl(org.contactEmail as string))}
            >
              {org.contactEmail}
            </Field>
          ) : null}
          {/* The slug is fixed at the first request (R4): the admin approves the URL too. */}
          <Field label={t('org.admin.publicUrl')}>{org.shareUrl}</Field>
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

        {pending === 'reject' || pending === 'revoke' ? (
          // Inline (not in a sheet): the keyboard must never cover the reason being typed.
          <View
            testID="org-review-reason-panel"
            style={[
              styles.confirm,
              { backgroundColor: colors.surface, borderColor: colors.danger },
            ]}
          >
            <Text style={[styles.confirmTitle, { color: colors.text }]} accessibilityRole="header">
              {sheetTitle}
            </Text>
            {pending === 'revoke' ? (
              <Text style={[styles.value, { color: colors.muted }]}>
                {t('org.admin.revokeConfirmBody')}
              </Text>
            ) : null}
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
              // Once the keyboard is up, keep the reason and its buttons above it.
              onFocus={() => setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 300)}
            />
            <Button
              testID="org-review-confirm"
              label={pending === 'revoke' ? t('org.admin.revoke') : t('org.admin.reject')}
              variant="danger"
              loading={review.isPending}
              onPress={confirm}
            />
            <Button
              label={t('common.cancel')}
              variant="secondary"
              disabled={review.isPending}
              onPress={close}
            />
          </View>
        ) : actions.length > 0 ? (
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
                onPress={() => openReason('reject')}
              />
            ) : null}
            {actions.includes('revoke') ? (
              <Button
                testID="org-revoke"
                label={t('org.admin.revoke')}
                variant="danger"
                onPress={() => openReason('revoke')}
              />
            ) : null}
          </View>
        ) : null}

        <ActionSheet
          visible={pending === 'approve'}
          onClose={close}
          title={sheetTitle}
          message={t('org.admin.approveConfirmBody')}
          cancelLabel={t('common.cancel')}
          actions={[
            {
              key: 'confirm',
              testID: 'org-approve-confirm',
              label: t('org.admin.approve'),
              icon: 'checkmark-circle-outline',
              loading: review.isPending,
              onPress: confirm,
            },
          ]}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Field({
  label,
  children,
  onPress,
}: {
  label: string;
  children: ReactNode;
  onPress?: () => void;
}) {
  const { colors } = useTheme();
  const content = (
    <>
      <Text style={[styles.label, { color: colors.muted }]}>{label}</Text>
      <Text
        style={[
          styles.value,
          onPress
            ? { color: colors.primary, textDecorationLine: 'underline' }
            : { color: colors.text },
        ]}
      >
        {children}
      </Text>
    </>
  );
  return onPress ? (
    <Pressable accessibilityRole="link" onPress={onPress} style={[styles.field, styles.link]}>
      {content}
    </Pressable>
  ) : (
    <View accessible style={styles.field}>
      {content}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.md },
  identity: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  identityText: { flex: 1, gap: spacing.xs, alignItems: 'flex-start' },
  name: { fontSize: 21, fontWeight: '800' },
  muted: { fontSize: 15 },
  card: { gap: spacing.sm, padding: spacing.md, borderWidth: 1, borderRadius: radius.md },
  field: { gap: 2 },
  link: { minHeight: MIN_TOUCH, justifyContent: 'center' },
  label: { fontSize: 13, fontWeight: '600' },
  value: { fontSize: 16, lineHeight: 22 },
  actions: { gap: spacing.sm },
  confirm: { gap: spacing.sm, padding: spacing.md, borderWidth: 1.5, borderRadius: radius.md },
  confirmTitle: { fontSize: 17, fontWeight: '800' },
});
