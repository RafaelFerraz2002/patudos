import { resetPasswordBodySchema } from '@patudos/shared';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, type TextInput } from 'react-native';
import { Button } from '@/components/ui/Button';
import { FormScreen } from '@/components/ui/FormScreen';
import { Notice } from '@/components/ui/Notice';
import { TextField } from '@/components/ui/TextField';
import { errorMessageKey, fieldForError } from '@/features/auth/error-message';
import { goToLogin } from '@/features/auth/navigation';
import { useResetPassword } from '@/features/auth/use-auth-mutations';
import { useFormState } from '@/features/auth/use-form-state';
import { validateForm } from '@/features/auth/validation';
import { useTheme } from '@/theme';

export default function ResetPasswordScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();
  const form = useFormState({ email: params.email ?? '', code: '', newPassword: '' });
  const reset = useResetPassword();
  const codeRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);

  const submit = () => {
    if (reset.isPending) return;
    const result = validateForm(resetPasswordBodySchema, {
      email: form.values.email.trim(),
      code: form.values.code.trim(),
      newPassword: form.values.newPassword,
    });
    if (result.errors) return form.setErrors(result.errors);
    reset.mutate(result.data, {
      onError: (err) => {
        const field = fieldForError(err);
        if (field) form.setFieldError(field, errorMessageKey(err));
      },
    });
  };

  const formError = reset.error && !fieldForError(reset.error) ? reset.error : null;

  if (reset.isSuccess) {
    return (
      <>
        <Stack.Screen options={{ title: t('auth.reset.title') }} />
        <FormScreen>
          <Notice kind="success" text={t('auth.reset.success')} />
          <Button label={t('auth.reset.goToLogin')} onPress={() => goToLogin(router)} />
        </FormScreen>
      </>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: t('auth.reset.title') }} />
      <FormScreen>
        <Notice kind="info" text={t('auth.forgot.sent')} />
        <Text style={[styles.intro, { color: colors.text }]}>{t('auth.reset.intro')}</Text>
        {formError ? <Notice kind="error" text={t(errorMessageKey(formError))} /> : null}
        <TextField
          label={t('auth.fields.email')}
          value={form.values.email}
          onChangeText={form.bind('email')}
          error={form.errors.email ? t(form.errors.email) : null}
          keyboardType="email-address"
          inputMode="email"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => codeRef.current?.focus()}
        />
        <TextField
          ref={codeRef}
          label={t('auth.fields.code')}
          value={form.values.code}
          onChangeText={(v) => form.setValue('code', v.replace(/\D/g, '').slice(0, 6))}
          error={form.errors.code ? t(form.errors.code) : null}
          keyboardType="number-pad"
          inputMode="numeric"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          maxLength={6}
          autoFocus={!!params.email}
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => passwordRef.current?.focus()}
        />
        <TextField
          ref={passwordRef}
          label={t('auth.fields.newPassword')}
          value={form.values.newPassword}
          onChangeText={form.bind('newPassword')}
          error={form.errors.newPassword ? t(form.errors.newPassword) : null}
          helper={t('auth.validation.min8')}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="done"
          onSubmitEditing={submit}
        />
        <Button label={t('auth.reset.submit')} onPress={submit} loading={reset.isPending} />
      </FormScreen>
    </>
  );
}

const styles = StyleSheet.create({ intro: { fontSize: 16, lineHeight: 23 } });
