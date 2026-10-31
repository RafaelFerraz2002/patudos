import { Ionicons } from '@expo/vector-icons';
import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useSession } from '@/auth/session-store';
import { useMe } from '@/auth/use-me';
import { Button } from '@/components/ui/Button';
import { FormScreen } from '@/components/ui/FormScreen';
import { Notice } from '@/components/ui/Notice';
import { TextField } from '@/components/ui/TextField';
import { TextLink } from '@/components/ui/TextLink';
import { fieldForError, errorMessageKey } from '@/features/auth/error-message';
import {
  googleErrorMessageKey,
  useAuthProviders,
  useGoogleAvailable,
} from '@/features/auth/use-google-sign-in';
import { useFormState } from '@/features/auth/use-form-state';
import { usePendingOutboxGuard } from '@/features/profile/use-pending-outbox-guard';
import {
  type DeleteAccountConfirmation,
  useDeleteAccount,
} from '@/features/profile/use-profile-mutations';
import { legalUrl, openLegal } from '@/lib/legal-links';
import { radius, spacing, useTheme } from '@/theme';
import { useMyOrganization } from '@/features/organizations/queries';

export default function DeleteAccountScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const form = useFormState({ password: '' });
  const remove = useDeleteAccount();
  const outboxGuard = usePendingOutboxGuard();
  const me = useMe();
  const sessionUser = useSession((s) => s.user);
  // A verified organization also loses its public page and seal: say so (final review FDES-02).
  const isOrg = (me.data ?? sessionUser)?.accountType === 'ORGANIZATION';
  const myOrg = useMyOrganization(isOrg);
  const verifiedOrgName = myOrg.data?.verificationStatus === 'VERIFIED' ? myOrg.data.name : null;
  const googleAvailable = useGoogleAvailable();
  const providers = useAuthProviders();
  // First providers answer still on its way: a spinner, neither the button nor the notice.
  const googleChecking = providers.isLoading;
  // The request failed (offline, timeout): "try again", never "Google is off" (decision 268).
  const googleCheckFailed = providers.isError && !googleAvailable;
  // How this account can confirm (decision 243): an older stored profile means a password.
  const methods = (me.data ?? sessionUser)?.authMethods ?? ['PASSWORD'];
  const hasPassword = methods.includes('PASSWORD');
  const hasGoogle = methods.includes('GOOGLE');
  const [preferGoogle, setPreferGoogle] = useState(false);
  const withGoogle = hasGoogle && (!hasPassword || preferGoogle);

  const confirm = (confirmation: DeleteAccountConfirmation) =>
    // Deleting the account ends the session, which drops unsent offline creations: ask first.
    outboxGuard.guard(() =>
      remove.mutate(confirmation, {
        onSuccess: (result) => {
          if (result === 'deleted') router.replace('/(tabs)/profile');
        },
        onError: (err) => {
          const field = fieldForError(err);
          if (field) form.setFieldError(field, errorMessageKey(err));
        },
      }),
    );

  const submit = () => {
    if (remove.isPending) return;
    if (!form.values.password) return form.setFieldError('password', 'auth.validation.required');
    confirm({ password: form.values.password });
  };

  const confirmWithGoogle = () => {
    if (remove.isPending) return;
    confirm({ google: true });
  };

  const formError = remove.error && !fieldForError(remove.error) ? remove.error : null;

  return (
    <>
      <Stack.Screen options={{ title: t('auth.deleteAccount.title') }} />
      <FormScreen>
        <View
          style={[styles.warning, { backgroundColor: colors.surface, borderColor: colors.danger }]}
        >
          <View style={styles.warningHeader}>
            <Ionicons
              name="warning-outline"
              size={24}
              color={colors.danger}
              accessibilityElementsHidden
            />
            <Text style={[styles.warningTitle, { color: colors.danger }]}>
              {t('auth.deleteAccount.warningTitle')}
            </Text>
          </View>
          <Text style={[styles.body, { color: colors.text }]}>
            {t('auth.deleteAccount.warningBody')}
          </Text>
          {verifiedOrgName ? (
            <Text style={[styles.body, { color: colors.text }]} testID="delete-account-org-note">
              {t('auth.deleteAccount.organizationNote', { name: verifiedOrgName })}
            </Text>
          ) : null}
          <Text style={[styles.body, { color: colors.muted }]}>
            {t('auth.deleteAccount.exportHint')}
          </Text>
        </View>

        {formError ? <Notice kind="error" text={t(googleErrorMessageKey(formError))} /> : null}

        {withGoogle ? (
          <>
            {googleChecking ? (
              <ActivityIndicator
                testID="delete-account-google-checking"
                accessibilityLabel={t('common.loading')}
                color={colors.muted}
              />
            ) : googleAvailable ? (
              <>
                <Text style={[styles.body, { color: colors.text }]}>
                  {t('auth.deleteAccount.googleBody')}
                </Text>
                {/* The most destructive action: the danger button, not Google's branded one
                    (which only allows "Continuar com o Google"; decision 268). The account
                    chooser that follows is the deliberate step. */}
                <Button
                  testID="delete-account-google"
                  label={t('auth.deleteAccount.confirmWithGoogle')}
                  onPress={confirmWithGoogle}
                  loading={remove.isPending}
                  style={{ backgroundColor: colors.danger, borderColor: colors.danger }}
                />
              </>
            ) : googleCheckFailed ? (
              <>
                <Notice kind="error" text={t('auth.deleteAccount.googleCheckFailed')} />
                <Button
                  testID="delete-account-google-retry"
                  label={t('common.retry')}
                  variant="secondary"
                  loading={providers.isFetching}
                  onPress={() => void providers.refetch()}
                />
              </>
            ) : (
              <>
                <Notice kind="info" text={t('auth.deleteAccount.googleUnavailable')} />
                {legalUrl('deleteAccount') ? (
                  <TextLink
                    testID="delete-account-request"
                    label={t('auth.deleteAccount.requestByEmail')}
                    accessibilityHint={t('legal.opensBrowser')}
                    onPress={() => void openLegal('deleteAccount')}
                  />
                ) : null}
              </>
            )}
            {hasPassword ? (
              <TextLink
                testID="delete-account-use-password"
                label={t('auth.deleteAccount.usePasswordInstead')}
                onPress={() => {
                  remove.reset();
                  setPreferGoogle(false);
                }}
              />
            ) : null}
          </>
        ) : (
          <>
            <TextField
              label={t('auth.fields.password')}
              value={form.values.password}
              onChangeText={form.bind('password')}
              error={form.errors.password ? t(form.errors.password) : null}
              helper={t('auth.deleteAccount.passwordHelp')}
              secureTextEntry
              autoCapitalize="none"
              autoComplete="current-password"
              textContentType="password"
              returnKeyType="done"
              onSubmitEditing={submit}
            />
            <Button
              label={t('auth.deleteAccount.submit')}
              onPress={submit}
              loading={remove.isPending}
              style={{ backgroundColor: colors.danger, borderColor: colors.danger }}
            />
            {hasGoogle && googleAvailable ? (
              <TextLink
                testID="delete-account-use-google"
                label={t('auth.deleteAccount.useGoogleInstead')}
                onPress={() => {
                  remove.reset();
                  setPreferGoogle(true);
                }}
              />
            ) : null}
          </>
        )}
        <Button
          label={t('common.cancel')}
          variant="secondary"
          disabled={remove.isPending}
          onPress={() => router.back()}
        />
      </FormScreen>
      {outboxGuard.sheet}
    </>
  );
}

const styles = StyleSheet.create({
  warning: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
  warningHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  warningTitle: { fontSize: 17, fontWeight: '700', flex: 1 },
  body: { fontSize: 15, lineHeight: 22 },
});
