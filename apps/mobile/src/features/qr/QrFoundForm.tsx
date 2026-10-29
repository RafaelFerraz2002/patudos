import { hasAnonymousContact, type LatLng, phoneSchema, QR_MESSAGE_MAX } from '@patudos/shared';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { useSession } from '@/auth/session-store';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { TextArea } from '@/components/ui/TextArea';
import { TextField } from '@/components/ui/TextField';
import { LocationPicker } from '@/features/alerts/LocationPicker';
import { usePinLocation } from '@/features/alerts/use-pin-location';
import { getErrorCode } from '@/features/auth/error-message';
import { LocationCard } from '@/features/feed/LocationCard';
import { radius, spacing, useTheme } from '@/theme';
import { useQrFound } from './queries';
import { useSentScanId, useSentScans } from './sent-scans-store';
import { useContactOwnerFromScan } from './use-qr-actions';

interface Props {
  token: string;
  animalName: string;
}

/**
 * "Encontrei este animal" from the app: message, optional phone and optional location (the map
 * only mounts when asked for). Signed in, the find records the scanner and "Falar com o dono"
 * opens a chat on the scan. Signed out, the user is invited to sign in *before* sending (and is
 * brought back here afterwards), since an anonymous find can never become a chat. A signed-in
 * find is remembered per token, so coming back to the page shows "Falar com o dono" on it.
 */
export function QrFoundForm({ token, animalName }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const signedIn = useSession((s) => s.status === 'signedIn');
  const userId = useSession((s) => s.user?.id ?? null);
  const rememberedScanId = useSentScanId(token, signedIn ? userId : null);
  const found = useQrFound(token);
  const contact = useContactOwnerFromScan();

  const [message, setMessage] = useState('');
  const [phone, setPhone] = useState('');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [withLocation, setWithLocation] = useState(false);
  const [location, setLocation] = useState<LatLng | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The sent find: who sent it matters (a later sign-in can't turn an anonymous scan into a chat).
  const [sent, setSent] = useState<{ id: string; signedIn: boolean; phone: boolean } | null>(null);

  const describe = (err: unknown) => {
    const generic = t('errors.INTERNAL_ERROR');
    const code = getErrorCode(err);
    return code ? t(`errors.${code}`, { defaultValue: generic }) : generic;
  };

  const submit = () => {
    setError(null);
    const trimmedPhone = phone.trim();
    if (trimmedPhone && !phoneSchema.safeParse(trimmedPhone).success) {
      setPhoneError(t('auth.validation.phone'));
      return;
    }
    setPhoneError(null);
    // Signed out, the owner can only answer through the phone or what the message says.
    if (!signedIn && !hasAnonymousContact(message, trimmedPhone)) {
      setError(t('errors.CONTACT_REQUIRED'));
      return;
    }
    found.mutate(
      {
        message: message.trim() || null,
        contactPhone: trimmedPhone || null,
        location: withLocation ? location : null,
      },
      {
        onSuccess: ({ id }) => {
          setSent({ id, signedIn, phone: !!trimmedPhone });
          if (signedIn && userId) useSentScans.getState().remember({ token, userId, scanId: id });
        },
        onError: (err) => setError(describe(err)),
      },
    );
  };

  const shown =
    sent ?? (rememberedScanId ? { id: rememberedScanId, signedIn: true, phone: false } : null);
  if (shown) {
    return (
      <View style={styles.form}>
        <Notice kind="success" text={t('qr.found.thanks', { name: animalName })} />
        {shown.signedIn ? (
          <>
            {contact.isError ? <Notice kind="error" text={describe(contact.error)} /> : null}
            <Button
              testID="qr-contact-owner"
              label={t('qr.found.contactOwner')}
              onPress={() => contact.mutate(shown.id)}
              loading={contact.isPending}
            />
          </>
        ) : shown.phone ? null : (
          // An anonymous scan can't become a chat later; the phone is the only way back.
          <Notice kind="info" text={t('qr.found.phoneNextTime')} />
        )}
      </View>
    );
  }

  const busy = found.isPending;
  return (
    <View
      style={[
        styles.form,
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
        {t('qr.found.title')}
      </Text>
      <Text style={[styles.body, { color: colors.muted }]}>
        {t('qr.found.body', { name: animalName })}
      </Text>
      {signedIn ? null : (
        // Sign in *before* sending: only a signed-in find can become a chat with the owner.
        <View style={styles.signIn}>
          <Notice kind="info" text={t('qr.found.signInToChat')} />
          <Button
            testID="qr-found-sign-in"
            label={t('auth.profile.signIn')}
            variant="secondary"
            onPress={() =>
              router.push({ pathname: '/(auth)/login', params: { redirect: `/q/${token}` } })
            }
            disabled={busy}
          />
        </View>
      )}
      <TextArea
        testID="qr-found-message"
        label={t('qr.found.message')}
        value={message}
        onChangeText={setMessage}
        placeholder={t('qr.found.messagePlaceholder')}
        maxLength={QR_MESSAGE_MAX}
        counter={t('social.composer.counter', { count: message.length, max: QR_MESSAGE_MAX })}
        editable={!busy}
        minLines={3}
      />
      <TextField
        testID="qr-found-phone"
        label={t('qr.found.phone')}
        value={phone}
        onChangeText={(text) => {
          setPhoneError(null);
          setPhone(text);
        }}
        keyboardType="phone-pad"
        autoComplete="tel"
        error={phoneError}
        editable={!busy}
      />
      {withLocation ? (
        <View style={styles.location}>
          <Text style={[styles.label, { color: colors.text }]}>{t('qr.found.location')}</Text>
          <FoundLocation onChange={setLocation} disabled={busy} />
          <Button
            label={t('qr.found.removeLocation')}
            variant="secondary"
            onPress={() => {
              setWithLocation(false);
              setLocation(null);
            }}
            disabled={busy}
          />
        </View>
      ) : (
        <Button
          testID="qr-found-add-location"
          label={t('qr.found.addLocation')}
          variant="secondary"
          onPress={() => setWithLocation(true)}
          disabled={busy}
        />
      )}
      {error ? <Notice kind="error" text={error} /> : null}
      <Button
        testID="qr-found-submit"
        label={t('qr.found.submit')}
        onPress={submit}
        loading={busy}
      />
    </View>
  );
}

/** Mounted only when the finder chooses to share a location (never prompts on its own). */
function FoundLocation({
  onChange,
  disabled,
}: {
  onChange: (value: LatLng | null) => void;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const pin = usePinLocation();

  // The pin (GPS fix or placed by hand) is what gets sent.
  useEffect(() => {
    onChange(pin.pin);
  }, [pin.pin, onChange]);

  return (
    <>
      {pin.showLocationCard ? (
        <LocationCard
          location={pin.location}
          idleBody={t('alerts.form.locationBody')}
          onDismiss={pin.dismissAsk}
        />
      ) : null}
      <LocationPicker
        value={pin.pin}
        onChange={pin.onChange}
        hint={t('qr.found.locationHint')}
        useMyLocationLabel={t('common.useMyLocation')}
        onUseMyLocation={pin.locateMe}
        locating={pin.locating}
        disabled={disabled}
      />
    </>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.md },
  card: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md },
  title: { fontSize: 18, fontWeight: '700' },
  body: { fontSize: 15, lineHeight: 21 },
  label: { fontSize: 15, fontWeight: '600' },
  location: { gap: spacing.sm },
  signIn: { gap: spacing.sm },
});
