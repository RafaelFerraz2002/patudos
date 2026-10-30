import { Ionicons } from '@expo/vector-icons';
import { Stack, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { FormScreen } from '@/components/ui/FormScreen';
import { Notice } from '@/components/ui/Notice';
import { TextField } from '@/components/ui/TextField';
import { errorMessageKey, fieldForError } from '@/features/auth/error-message';
import { useFormState } from '@/features/auth/use-form-state';
import { usePendingOutboxGuard } from '@/features/profile/use-pending-outbox-guard';
import { useDeleteAccount } from '@/features/profile/use-profile-mutations';
import { radius, spacing, useTheme } from '@/theme';

export default function DeleteAccountScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const form = useFormState({ password: '' });
  const remove = useDeleteAccount();
  const outboxGuard = usePendingOutboxGuard();

  const submit = () => {
    if (remove.isPending) return;
    if (!form.values.password) return form.setFieldError('password', 'auth.validation.required');
    const password = form.values.password;
    // Deleting the account ends the session, which drops unsent offline creations: ask first.
    outboxGuard.guard(() =>
      remove.mutate(password, {
        onSuccess: () => router.replace('/(tabs)/profile'),
        onError: (err) => {
          const field = fieldForError(err);
          if (field) form.setFieldError(field, errorMessageKey(err));
        },
      }),
    );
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

        {formError ? <Notice kind="error" text={t(errorMessageKey(formError))} /> : null}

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
