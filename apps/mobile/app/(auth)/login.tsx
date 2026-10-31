import {
  AUTH_ERROR_CODES,
  displayNameFromGoogle,
  LEGAL_VERSION,
  loginBodySchema,
} from '@patudos/shared';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, type TextInput, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { FormScreen } from '@/components/ui/FormScreen';
import { Notice } from '@/components/ui/Notice';
import { TextField } from '@/components/ui/TextField';
import { TextLink } from '@/components/ui/TextLink';
import { errorMessageKey, fieldForError, getErrorCode } from '@/features/auth/error-message';
import { type GoogleAccount, signOutOfGoogle } from '@/features/auth/google';
import { GoogleSignInSection } from '@/features/auth/GoogleSignInSection';
import { GoogleTermsCard } from '@/features/auth/GoogleTermsCard';
import { goToProfile } from '@/features/auth/navigation';
import { useLogin } from '@/features/auth/use-auth-mutations';
import { useFormState } from '@/features/auth/use-form-state';
import {
  googleErrorMessageKey,
  type GoogleSignInVars,
  useGoogleAvailable,
  useGoogleSignIn,
} from '@/features/auth/use-google-sign-in';
import { validateForm } from '@/features/auth/validation';
import { detectLocale } from '@/i18n';
import { spacing, useTheme } from '@/theme';

export default function LoginScreen() {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  // Set by screens that send the user here and want them back afterwards (e.g. the QR page).
  const { redirect } = useLocalSearchParams<{ redirect?: string }>();
  const form = useFormState({ email: '', password: '' });
  const login = useLogin();
  const passwordRef = useRef<TextInput>(null);
  const googleAvailable = useGoogleAvailable();
  const google = useGoogleSignIn();
  // The Google account still without a Patudos account: kept in state, never in route params.
  const [newAccount, setNewAccount] = useState<GoogleAccount | null>(null);

  const continueWithGoogle = (vars: Omit<GoogleSignInVars, 'locale'> = {}) => {
    if (google.isPending || login.isPending) return;
    login.reset();
    google.mutate(
      { ...vars, locale: detectLocale(i18n.language) },
      {
        onSuccess: (result) => {
          if (result.kind === 'signedIn') goToProfile(router, redirect);
          else if (result.kind === 'needsTerms') setNewAccount(result.account);
        },
        onError: (err) => {
          // The card's token expired (1 h) or was refused: back to the form, where the error
          // shows and the next tap opens the chooser again with a fresh token.
          if (getErrorCode(err) === AUTH_ERROR_CODES.INVALID_GOOGLE_TOKEN) setNewAccount(null);
        },
      },
    );
  };

  const cancelNewAccount = () => {
    setNewAccount(null);
    google.reset();
    void signOutOfGoogle();
  };

  const submit = () => {
    if (login.isPending || google.isPending) return;
    google.reset();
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

  const formErrorKey =
    login.error && !fieldForError(login.error)
      ? errorMessageKey(login.error)
      : google.error
        ? googleErrorMessageKey(google.error)
        : null;
  // Static hint (it never says whether the email exists): accounts made with Google have no
  // password (decision 242).
  const showGoogleHint =
    googleAvailable && getErrorCode(login.error) === AUTH_ERROR_CODES.INVALID_CREDENTIALS;

  if (newAccount) {
    return (
      <>
        <Stack.Screen options={{ title: t('auth.google.newAccountTitle') }} />
        <FormScreen>
          {formErrorKey ? <Notice kind="error" text={t(formErrorKey)} /> : null}
          <GoogleTermsCard
            email={newAccount.email}
            displayName={displayNameFromGoogle(newAccount.name, newAccount.email)}
            creating={google.isPending}
            onCreate={() =>
              continueWithGoogle({ account: newAccount, termsVersion: LEGAL_VERSION })
            }
            onCancel={cancelNewAccount}
          />
        </FormScreen>
      </>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: t('auth.login.title') }} />
      <FormScreen>
        {formErrorKey ? <Notice kind="error" text={t(formErrorKey)} /> : null}
        {showGoogleHint ? (
          <Text testID="login-google-hint" style={[styles.hint, { color: colors.muted }]}>
            {t('auth.login.googleHint')}
          </Text>
        ) : null}
        {googleAvailable ? (
          <GoogleSignInSection
            onPress={() => continueWithGoogle()}
            loading={google.isPending}
            disabled={login.isPending}
          />
        ) : null}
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
          disabled={google.isPending}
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
  hint: { fontSize: 14, lineHeight: 20 },
  links: { marginTop: spacing.sm, gap: spacing.xs },
});
