import {
  ORG_DESCRIPTION_MAX,
  ORG_OPENING_HOURS_MAX,
  ORGANIZATION_KINDS,
  type OwnOrganization,
} from '@patudos/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { ButtonRow } from '@/components/ui/ButtonRow';
import { Chip } from '@/components/ui/Chip';
import { FormScreen } from '@/components/ui/FormScreen';
import { Notice } from '@/components/ui/Notice';
import { PhotoGrid } from '@/components/ui/PhotoGrid';
import { Section } from '@/components/ui/Section';
import { TextArea } from '@/components/ui/TextArea';
import { TextField } from '@/components/ui/TextField';
import { LocationPicker } from '@/features/alerts/LocationPicker';
import { usePinLocation } from '@/features/alerts/use-pin-location';
import { usePhotoUploads } from '@/features/animals/use-photo-uploads';
import { type FieldErrors } from '@/features/auth/validation';
import { LocationCard } from '@/features/feed/LocationCard';
import { radius, spacing, useTheme } from '@/theme';
import {
  changesReviewedFields,
  describeOrgError,
  emptyOrgForm,
  type OrgField,
  type OrgFormValues,
  orgFormFromOwn,
  validateOrgForm,
} from './org-form';
import { useSaveOrganization } from './queries';

interface Props {
  /** null: a new request (POST); otherwise edit / resubmit (PATCH). */
  org: OwnOrganization | null;
}

/**
 * Request or edit an organization. The intro explains the review and that the place is public
 * and exact; on a VERIFIED one, changing the name, type or NIF shows that it goes back to
 * review. Validation uses the shared zod schema (the API's own rules).
 */
export function OrganizationForm({ org }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const save = useSaveOrganization();
  // The place is public and exact (O5): never pre-place it at the device (often the home).
  const pin = usePinLocation(org?.location ?? null, { autoLocate: false });
  const logo = usePhotoUploads(org?.logo ? [org.logo] : [], 1);
  const [values, setValues] = useState<OrgFormValues>(() =>
    org ? orgFormFromOwn(org) : emptyOrgForm(),
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);

  const message = (field: OrgField) => (errors[field] ? t(errors[field]) : undefined);
  const set = <K extends keyof OrgFormValues>(key: K, value: OrgFormValues[K]) => {
    setErrors((e) => (e[key] ? { ...e, [key]: '' } : e));
    setValues((v) => ({ ...v, [key]: value }));
  };
  const bind = (key: Exclude<keyof OrgFormValues, 'kind' | 'location'>) => (text: string) =>
    set(key, text);

  const backToReview =
    org?.verificationStatus === 'VERIFIED' &&
    changesReviewedFields(org, { ...values, location: pin.pin });

  const submit = () => {
    if (save.isPending) return;
    setApiError(null);
    if (logo.uploading) {
      setErrors((e) => ({ ...e, logoPhotoId: 'animals.photos.uploading' }));
      return;
    }
    const result = validateOrgForm({ ...values, location: pin.pin }, logo.photos[0]?.id ?? null);
    if (!result.ok) {
      setErrors(result.errors);
      setApiError(t('errors.VALIDATION_ERROR'));
      return;
    }
    setErrors({});
    save.mutate(
      org ? { mode: 'update', body: result.body } : { mode: 'create', body: result.body },
      {
        onSuccess: () => {
          if (org) router.back();
          else
            router.replace({ pathname: '/profile/organization', params: { notice: 'submitted' } });
        },
        onError: (err) => {
          const described = describeOrgError(err);
          setErrors(described.fields);
          setApiError(t(described.messageKey, { defaultValue: t('org.form.saveError') }));
        },
      },
    );
  };

  const busy = save.isPending;
  const submitLabel = !org
    ? t('org.form.submit')
    : org.verificationStatus === 'REJECTED'
      ? t('org.form.resubmit')
      : t('org.form.save');

  return (
    <FormScreen>
      {org?.verificationStatus === 'VERIFIED' ? null : (
        <Notice kind="info" text={t('org.form.intro')} />
      )}

      <Section title={t('org.form.kind')} error={message('kind')}>
        <View style={styles.chips} accessibilityRole="radiogroup">
          {ORGANIZATION_KINDS.map((kind) => (
            <Chip
              key={kind}
              testID={`org-kind-${kind}`}
              label={t(`org.kind.${kind}`)}
              selected={values.kind === kind}
              onPress={() => set('kind', kind)}
              disabled={busy}
            />
          ))}
        </View>
      </Section>

      <TextField
        testID="org-name"
        label={t('org.form.name')}
        value={values.name}
        onChangeText={bind('name')}
        error={message('name')}
        autoCapitalize="words"
        maxLength={80}
        editable={!busy}
      />

      {backToReview ? <Notice kind="info" text={t('org.form.reviewWarning')} /> : null}

      <TextArea
        testID="org-description"
        label={t('org.form.optional', { label: t('org.form.description') })}
        value={values.description}
        onChangeText={bind('description')}
        helper={t('org.form.descriptionHint')}
        error={message('description')}
        maxLength={ORG_DESCRIPTION_MAX}
        counter={t('social.composer.counter', {
          count: values.description.length,
          max: ORG_DESCRIPTION_MAX,
        })}
        minLines={3}
        editable={!busy}
      />

      <TextField
        testID="org-address"
        label={t('org.form.address')}
        value={values.addressText}
        onChangeText={bind('addressText')}
        error={message('addressText')}
        autoComplete="street-address"
        maxLength={200}
        editable={!busy}
      />

      <Section title={t('org.form.location')}>
        {pin.showLocationCard ? (
          <LocationCard
            location={pin.location}
            idleBody={t('org.form.locationExplain')}
            onDismiss={pin.dismissAsk}
          />
        ) : null}
        <LocationPicker
          value={pin.pin}
          onChange={(value) => {
            set('location', value);
            pin.onChange(value);
          }}
          hint={t('org.form.locationHint')}
          warning={t('org.form.locationPublic')}
          error={message('location')}
          useMyLocationLabel={t('common.useMyLocation')}
          onUseMyLocation={() => {
            setErrors((e) => ({ ...e, location: '' }));
            pin.locateMe();
          }}
          locating={pin.locating}
          disabled={busy}
        />
      </Section>

      <TextField
        testID="org-phone"
        label={t('org.form.phone')}
        value={values.phone}
        onChangeText={bind('phone')}
        error={message('phone')}
        keyboardType="phone-pad"
        inputMode="tel"
        autoComplete="tel"
        maxLength={20}
        editable={!busy}
      />
      <TextField
        testID="org-website"
        label={t('org.form.optional', { label: t('org.form.website') })}
        value={values.website}
        onChangeText={bind('website')}
        helper={t('org.form.websiteHint')}
        error={message('website')}
        keyboardType="url"
        inputMode="url"
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={200}
        editable={!busy}
      />
      <TextField
        testID="org-email"
        label={t('org.form.optional', { label: t('org.form.contactEmail') })}
        value={values.contactEmail}
        onChangeText={bind('contactEmail')}
        helper={t('org.form.contactEmailHint')}
        error={message('contactEmail')}
        keyboardType="email-address"
        inputMode="email"
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={254}
        editable={!busy}
      />
      <TextArea
        testID="org-hours"
        label={t('org.form.optional', { label: t('org.form.openingHours') })}
        value={values.openingHours}
        onChangeText={bind('openingHours')}
        helper={t('org.form.openingHoursHint')}
        error={message('openingHours')}
        maxLength={ORG_OPENING_HOURS_MAX}
        minLines={2}
        editable={!busy}
      />

      <Section
        title={t('org.form.optional', { label: t('org.form.logo') })}
        error={message('logoPhotoId')}
      >
        {logo.permissionPrompt ? (
          <View
            style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
            accessibilityRole="alert"
          >
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              {t('animals.photos.permissionTitle')}
            </Text>
            <Text style={[styles.cardBody, { color: colors.muted }]}>
              {logo.permissionPrompt === 'blocked'
                ? t('animals.photos.permissionBlockedBody')
                : t('animals.photos.permissionBody')}
            </Text>
            <ButtonRow>
              <Button
                label={t('common.cancel')}
                variant="secondary"
                onPress={logo.dismissPermission}
              />
              <Button
                label={
                  logo.permissionPrompt === 'blocked'
                    ? t('animals.photos.permissionOpenSettings')
                    : t('animals.photos.permissionContinue')
                }
                onPress={() => void logo.confirmPermission()}
              />
            </ButtonRow>
          </View>
        ) : null}
        <PhotoGrid
          tiles={logo.tiles}
          max={1}
          onAdd={() => void logo.add()}
          onRemove={logo.remove}
          onRetry={logo.retry}
          disabled={busy}
          labels={{
            add: t('org.form.logoAdd'),
            remove: t('org.form.logoRemove'),
            retry: t('animals.photos.retry'),
            uploading: t('animals.photos.uploading'),
            failed: t('animals.photos.failed'),
            tile: () => t('org.form.logo'),
          }}
        />
      </Section>

      <TextField
        testID="org-nif"
        label={t('org.form.optional', { label: t('org.form.nif') })}
        value={values.nif}
        onChangeText={bind('nif')}
        helper={t('org.form.nifHint')}
        error={message('nif')}
        keyboardType="number-pad"
        inputMode="numeric"
        maxLength={11}
        editable={!busy}
      />

      {apiError ? <Notice kind="error" text={apiError} /> : null}
      {/* Again next to the button: the edited field (NIF, type) may be far from the name. */}
      {backToReview ? <Notice kind="info" text={t('org.form.reviewWarning')} /> : null}
      <Button testID="org-submit" label={submitLabel} onPress={submit} loading={busy} />
      <Button
        label={t('common.cancel')}
        variant="secondary"
        disabled={busy}
        onPress={() => router.back()}
      />
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  card: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
  cardTitle: { fontSize: 16, fontWeight: '700' },
  cardBody: { fontSize: 14, lineHeight: 20 },
});
