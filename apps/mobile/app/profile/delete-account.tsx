import { Ionicons } from '@expo/vector-icons';
import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { useSession } from '@/auth/session-store';
import { useMe } from '@/auth/use-me';
import { Button } from '@/components/ui/Button';
import { FormScreen } from '@/components/ui/FormScreen';
import { GoogleSignInButton } from '@/components/ui/GoogleSignInButton';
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

export default function DeleteAccountScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const form = useFormState({ password: '' });
  const remove = useDeleteAccount();
  const outboxGuard = usePendingOutboxGuard();
  const me = useMe();
  const sessionUser = useSession((s) => s.user);
  const googleAvailable = useGoogleAvailable();
  // First providers answer still on its way: neither the button nor the "unavailable" notice.
  const googleChecking = useAuthProviders().isLoading;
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
          <Text style={[styles.body, { color: colors.muted }]}>
            {t('auth.deleteAccount.exportHint')}
          </Text>
        </View>

        {formError ? <Notice kind="error" text={t(googleErrorMessageKey(formError))} /> : null}

        {withGoogle ? (
          googleChecking ? null : googleAvailable ? (
            <>
              <Text style={[styles.body, { color: colors.text }]}>
                {t('auth.deleteAccount.googleBody')}
              </Text>
              <GoogleSignInButton
                testID="delete-account-google"
                label={t('auth.deleteAccount.confirmWithGoogle')}
                onPress={confirmWithGoogle}
                loading={remove.isPending}
              />
            </>
          ) : (
            <>
              <Notice kind="info" text={t('auth.deleteAccount.googleUnavailable')} />
              {legalUrl('deleteAccount') ? (
                <TextLink
                  testID="delete-account-request"
                  label={t('legal.privacy')}
                  accessibilityHint={t('legal.opensBrowser')}
                  onPress={() => void openLegal('deleteAccount')}
                />
              ) : null}
            </>
          )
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
