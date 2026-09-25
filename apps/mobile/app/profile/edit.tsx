import { type Locale, updateMeBodySchema } from '@patudos/shared';
import { Stack, useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { type TextInput } from 'react-native';
import { useSession } from '@/auth/session-store';
import { useMe } from '@/auth/use-me';
import { Button } from '@/components/ui/Button';
import { FormScreen } from '@/components/ui/FormScreen';
import { Notice } from '@/components/ui/Notice';
import { Screen } from '@/components/ui/Screen';
import { StateView } from '@/components/ui/StateView';
import { TextField } from '@/components/ui/TextField';
import { errorMessageKey } from '@/features/auth/error-message';
import { useFormState } from '@/features/auth/use-form-state';
import { validateForm } from '@/features/auth/validation';
import { LocalePicker } from '@/features/profile/LocalePicker';
import { useUpdateMe } from '@/features/profile/use-profile-mutations';

export default function EditProfileScreen() {
  const { t } = useTranslation();
  const sessionUser = useSession((s) => s.user);
  const me = useMe();
  const user = me.data ?? sessionUser;

  return (
    <>
      <Stack.Screen options={{ title: t('auth.editProfile.title') }} />
      {user ? (
        <EditProfileForm
          key={user.id}
          initial={{ displayName: user.displayName, phone: user.phone ?? '', locale: user.locale }}
        />
      ) : (
        <Screen>
          {me.isError ? (
            <StateView
              kind="error"
              title={t('auth.profile.loadErrorTitle')}
              body={t(errorMessageKey(me.error))}
              actionLabel={t('common.retry')}
              onAction={() => void me.refetch()}
            />
          ) : (
            <StateView kind="loading" title={t('common.loading')} />
          )}
        </Screen>
      )}
    </>
  );
}

type FormValues = { displayName: string; phone: string; locale: Locale };

function EditProfileForm({ initial }: { initial: FormValues }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const form = useFormState<FormValues>(initial);
  const update = useUpdateMe();
  const phoneRef = useRef<TextInput>(null);
  const savedLocale = useRef<Locale | null>(null);

  // Switch the UI language only once the server has accepted the change.
  useEffect(() => {
    if (update.isSuccess && savedLocale.current && i18n.language !== savedLocale.current) {
      void i18n.changeLanguage(savedLocale.current);
    }
  }, [update.isSuccess, i18n]);

  const submit = () => {
    if (update.isPending) return;
    const phone = form.values.phone.trim();
    const result = validateForm(updateMeBodySchema, {
      displayName: form.values.displayName,
      phone: phone === '' ? null : phone,
      locale: form.values.locale,
    });
    if (result.errors) return form.setErrors(result.errors);
    savedLocale.current = result.data.locale ?? null;
    update.mutate(result.data, { onSuccess: () => router.back() });
  };

  return (
    <FormScreen>
      {update.error ? <Notice kind="error" text={t(errorMessageKey(update.error))} /> : null}
      <TextField
        label={t('auth.fields.displayName')}
        value={form.values.displayName}
        onChangeText={form.bind('displayName')}
        error={form.errors.displayName ? t(form.errors.displayName) : null}
        autoCapitalize="words"
        autoComplete="name"
        textContentType="name"
        maxLength={60}
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => phoneRef.current?.focus()}
      />
      <TextField
        ref={phoneRef}
        label={t('auth.fields.phone')}
        value={form.values.phone}
        onChangeText={form.bind('phone')}
        error={form.errors.phone ? t(form.errors.phone) : null}
        helper={t('auth.editProfile.phoneNote')}
        keyboardType="phone-pad"
        inputMode="tel"
        autoComplete="tel"
        textContentType="telephoneNumber"
        maxLength={20}
        returnKeyType="done"
        onSubmitEditing={submit}
      />
      <LocalePicker
        value={form.values.locale}
        onChange={(locale) => form.setValue('locale', locale)}
        disabled={update.isPending}
      />
      <Button label={t('common.save')} onPress={submit} loading={update.isPending} />
      <Button
        label={t('common.cancel')}
        variant="secondary"
        disabled={update.isPending}
        onPress={() => router.back()}
      />
    </FormScreen>
  );
}
