import { LEGAL_VERSION } from '@patudos/shared';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, type TextInput, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { FormScreen } from '@/components/ui/FormScreen';
import { LegalLinks } from '@/components/ui/LegalLinks';
import { Notice } from '@/components/ui/Notice';
import { TextField } from '@/components/ui/TextField';
import { TextLink } from '@/components/ui/TextLink';
import { errorMessageKey, fieldForError } from '@/features/auth/error-message';
import { GoogleSignInSection } from '@/features/auth/GoogleSignInSection';
import { goToProfile } from '@/features/auth/navigation';
import { registerFormSchema } from '@/features/auth/schemas';
import { useRegister } from '@/features/auth/use-auth-mutations';
import { useFormState } from '@/features/auth/use-form-state';
import {
  googleErrorMessageKey,
  useGoogleAvailable,
  useGoogleSignIn,
} from '@/features/auth/use-google-sign-in';
import { validateForm } from '@/features/auth/validation';
import { detectLocale } from '@/i18n';
import { spacing, useTheme } from '@/theme';

export default function RegisterScreen() {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const { redirect } = useLocalSearchParams<{ redirect?: string }>();
  const form = useFormState({ displayName: '', email: '', password: '', confirmPassword: '' });
  const register = useRegister();
  const emailRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
  const confirmRef = useRef<TextInput>(null);
  const googleAvailable = useGoogleAvailable();
  const google = useGoogleSignIn();

  // The terms note already sits above both buttons, so Google sends the accepted version at once
  // (ignored by the API for an account that already exists; decision 249).
  const continueWithGoogle = () => {
    if (google.isPending || register.isPending) return;
    register.reset();
    google.mutate(
      { locale: detectLocale(i18n.language), termsVersion: LEGAL_VERSION },
      { onSuccess: (result) => result.kind === 'signedIn' && goToProfile(router, redirect) },
    );
  };

  const submit = () => {
    if (register.isPending || google.isPending) return;
    google.reset();
    const result = validateForm(registerFormSchema, {
      displayName: form.values.displayName,
      email: form.values.email.trim(),
      password: form.values.password,
      confirmPassword: form.values.confirmPassword,
      locale: detectLocale(i18n.language),
    });
    if (result.errors) return form.setErrors(result.errors);
    const { email, password, displayName, locale, termsVersion } = result.data;
    register.mutate(
      { email, password, displayName, locale, termsVersion },
      {
        onSuccess: () => goToProfile(router, redirect),
        onError: (err) => {
          const field = fieldForError(err);
          if (field) form.setFieldError(field, errorMessageKey(err));
        },
      },
    );
  };

  const formErrorKey =
    register.error && !fieldForError(register.error)
      ? errorMessageKey(register.error)
      : google.error
        ? googleErrorMessageKey(google.error)
        : null;

  return (
    <>
      <Stack.Screen options={{ title: t('auth.register.title') }} />
      <FormScreen>
        {formErrorKey ? <Notice kind="error" text={t(formErrorKey)} /> : null}
        <TextField
          label={t('auth.fields.displayName')}
          value={form.values.displayName}
          onChangeText={form.bind('displayName')}
          testID="register-name"
          error={form.errors.displayName ? t(form.errors.displayName) : null}
          autoCapitalize="words"
          autoComplete="name"
          textContentType="name"
          maxLength={60}
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => emailRef.current?.focus()}
        />
        <TextField
          ref={emailRef}
          label={t('auth.fields.email')}
          value={form.values.email}
          onChangeText={form.bind('email')}
          testID="register-email"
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
          label={t('auth.fields.password')}
          value={form.values.password}
          onChangeText={form.bind('password')}
          testID="register-password"
          error={form.errors.password ? t(form.errors.password) : null}
          helper={t('auth.validation.min8')}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => confirmRef.current?.focus()}
        />
        <TextField
          ref={confirmRef}
          label={t('auth.fields.confirmPassword')}
          value={form.values.confirmPassword}
          onChangeText={form.bind('confirmPassword')}
          testID="register-confirm"
          error={form.errors.confirmPassword ? t(form.errors.confirmPassword) : null}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="done"
          onSubmitEditing={submit}
        />
        {/* Accepting = creating the account (decision 186): no checkbox, the note sits by the button. */}
        <View style={styles.legal}>
          <Text style={[styles.terms, { color: colors.muted }]}>
            {t('auth.register.termsNote')}
          </Text>
          <LegalLinks />
        </View>
        <Button
          testID="register-submit"
          label={t('auth.register.submit')}
          onPress={submit}
          loading={register.isPending}
          disabled={google.isPending}
        />
        {googleAvailable ? (
          <GoogleSignInSection
            onPress={continueWithGoogle}
            loading={google.isPending}
            disabled={register.isPending}
          />
        ) : null}
        <TextLink
          prefix={t('auth.register.hasAccount')}
          label={t('auth.register.login')}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/login'))}
          style={styles.link}
        />
      </FormScreen>
    </>
  );
}

const styles = StyleSheet.create({
  legal: { gap: spacing.xs },
  terms: { fontSize: 13, lineHeight: 18 },
  link: { marginTop: spacing.xs },
});
