import { forgotPasswordBodySchema } from '@patudos/shared';
import { Stack, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';
import { Button } from '@/components/ui/Button';
import { FormScreen } from '@/components/ui/FormScreen';
import { Notice } from '@/components/ui/Notice';
import { TextField } from '@/components/ui/TextField';
import { errorMessageKey } from '@/features/auth/error-message';
import { useForgotPassword } from '@/features/auth/use-auth-mutations';
import { useFormState } from '@/features/auth/use-form-state';
import { validateForm } from '@/features/auth/validation';
import { useTheme } from '@/theme';

export default function ForgotPasswordScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const form = useFormState({ email: '' });
  const forgot = useForgotPassword();

  const submit = () => {
    if (forgot.isPending) return;
    const result = validateForm(forgotPasswordBodySchema, { email: form.values.email.trim() });
    if (result.errors) return form.setErrors(result.errors);
    const { email } = result.data;
    forgot.mutate(email, {
      // The API always answers 202; the reset screen repeats the neutral "if it exists" copy.
      onSuccess: () => router.push({ pathname: '/reset-password', params: { email } }),
    });
  };

  return (
    <>
      <Stack.Screen options={{ title: t('auth.forgot.title') }} />
      <FormScreen>
        <Text style={[styles.intro, { color: colors.text }]}>{t('auth.forgot.intro')}</Text>
        {forgot.error ? <Notice kind="error" text={t(errorMessageKey(forgot.error))} /> : null}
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
          autoFocus
          returnKeyType="send"
          onSubmitEditing={submit}
        />
        <Button label={t('auth.forgot.submit')} onPress={submit} loading={forgot.isPending} />
      </FormScreen>
    </>
  );
}

const styles = StyleSheet.create({ intro: { fontSize: 16, lineHeight: 23 } });
