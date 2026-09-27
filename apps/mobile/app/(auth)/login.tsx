import { loginBodySchema } from '@patudos/shared';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, type TextInput, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { FormScreen } from '@/components/ui/FormScreen';
import { Notice } from '@/components/ui/Notice';
import { TextField } from '@/components/ui/TextField';
import { TextLink } from '@/components/ui/TextLink';
import { errorMessageKey, fieldForError } from '@/features/auth/error-message';
import { goToProfile } from '@/features/auth/navigation';
import { useLogin } from '@/features/auth/use-auth-mutations';
import { useFormState } from '@/features/auth/use-form-state';
import { validateForm } from '@/features/auth/validation';
import { spacing } from '@/theme';

export default function LoginScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  // Set by screens that send the user here and want them back afterwards (e.g. the QR page).
  const { redirect } = useLocalSearchParams<{ redirect?: string }>();
  const form = useFormState({ email: '', password: '' });
  const login = useLogin();
  const passwordRef = useRef<TextInput>(null);

  const submit = () => {
    if (login.isPending) return;
    const result = validateForm(loginBodySchema, {
      email: form.values.email.trim(),
      password: form.values.password,
    });
    if (result.errors) return form.setErrors(result.errors);
    login.mutate(result.data, {
      onSuccess: () => goToProfile(router, redirect),
      onError: (err) => {
        const field = fieldForError(err);
        if (field) form.setFieldError(field, errorMessageKey(err));
      },
    });
  };

  const formError = login.error && !fieldForError(login.error) ? login.error : null;

  return (
    <>
      <Stack.Screen options={{ title: t('auth.login.title') }} />
      <FormScreen>
        {formError ? <Notice kind="error" text={t(errorMessageKey(formError))} /> : null}
        <TextField
          testID="login-email"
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
          onSubmitEditing={() => passwordRef.current?.focus()}
        />
        <TextField
          ref={passwordRef}
          testID="login-password"
          label={t('auth.fields.password')}
          value={form.values.password}
          onChangeText={form.bind('password')}
          error={form.errors.password ? t(form.errors.password) : null}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="done"
          onSubmitEditing={submit}
        />
        <Button
          testID="login-submit"
          label={t('auth.login.submit')}
          onPress={submit}
          loading={login.isPending}
          style={styles.submit}
        />
        <View style={styles.links}>
          <TextLink
            label={t('auth.login.forgot')}
            onPress={() => router.push('/forgot-password')}
          />
          <TextLink
            prefix={t('auth.login.noAccount')}
            label={t('auth.login.register')}
            onPress={() =>
              router.push(redirect ? { pathname: '/register', params: { redirect } } : '/register')
            }
          />
        </View>
      </FormScreen>
    </>
  );
}

const styles = StyleSheet.create({
  submit: { marginTop: spacing.sm },
  links: { marginTop: spacing.sm, gap: spacing.xs },
});
