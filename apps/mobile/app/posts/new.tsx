import {
  createPostBodySchema,
  POST_CAPTION_MAX,
  POST_MAX_ANIMALS,
  POST_MAX_PHOTOS,
  type Post,
} from '@patudos/shared';
import { Stack, useRouter } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { type Animal } from '@/api/animals';
import { ApiClientError } from '@/api/client';
import { useSession } from '@/auth/session-store';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { FormScreen } from '@/components/ui/FormScreen';
import { Notice } from '@/components/ui/Notice';
import { PhotoGrid } from '@/components/ui/PhotoGrid';
import { Screen } from '@/components/ui/Screen';
import { StateView } from '@/components/ui/StateView';
import { TextArea } from '@/components/ui/TextArea';
import { useMyAnimals } from '@/features/animals/queries';
import { usePhotoUploads } from '@/features/animals/use-photo-uploads';
import { LocationCard } from '@/features/feed/LocationCard';
import { useApproxLocation } from '@/features/feed/use-location';
import { useCreatePost } from '@/features/posts/queries';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';

type FieldKey = 'animalIds' | 'photoIds' | 'caption';
type FieldErrors = Partial<Record<FieldKey, string>>;

export default function NewPostScreen() {
  const { t } = useTranslation();
  const status = useSession((s) => s.status);
  return (
    <>
      <Stack.Screen options={{ title: t('social.composer.title') }} />
      {status === 'loading' ? (
        <Screen>
          <StateView kind="loading" title={t('common.loading')} />
        </Screen>
      ) : status === 'signedOut' ? (
        <SignedOut />
      ) : (
        <ComposerGate />
      )}
    </>
  );
}

function SignedOut() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <Screen>
      <StateView
        kind="empty"
        title={t('social.composer.signInTitle')}
        body={t('social.composer.signInBody')}
        icon="person-circle-outline"
        actionLabel={t('social.feed.signIn')}
        onAction={() => router.push('/(auth)/login')}
      />
    </Screen>
  );
}

/** Loads my animals: a post needs at least one, so no animals → send the user to create one. */
function ComposerGate() {
  const { t } = useTranslation();
  const router = useRouter();
  const animals = useMyAnimals();

  if (animals.isPending) {
    return (
      <Screen>
        <StateView kind="loading" title={t('common.loading')} />
      </Screen>
    );
  }
  if (animals.isError) {
    return (
      <Screen>
        <StateView
          kind="error"
          title={t('social.composer.animalsLoadError')}
          actionLabel={t('common.retry')}
          onAction={() => void animals.refetch()}
        />
      </Screen>
    );
  }
  if (animals.data.length === 0) {
    return (
      <Screen>
        <StateView
          kind="empty"
          title={t('social.composer.noAnimalsTitle')}
          body={t('social.composer.noAnimalsBody')}
          icon="paw-outline"
          actionLabel={t('social.composer.addAnimal')}
          onAction={() => router.push('/animals/new')}
        />
      </Screen>
    );
  }
  return <ComposerForm animals={animals.data} />;
}

function ComposerForm({ animals }: { animals: Animal[] }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const create = useCreatePost();
  const uploads = usePhotoUploads([], POST_MAX_PHOTOS);
  const location = useApproxLocation();

  // A single animal is preselected; otherwise the user picks.
  const [animalIds, setAnimalIds] = useState<string[]>(() =>
    animals.length === 1 ? animals.map((a) => a.id) : [],
  );
  const [caption, setCaption] = useState('');
  const [visibility, setVisibility] = useState<Post['visibility']>('PUBLIC');
  const [includeLocation, setIncludeLocation] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);

  const clearError = (key: FieldKey) =>
    setErrors((e) => (key in e ? { ...e, [key]: undefined } : e));

  const toggleAnimal = (id: string) => {
    clearError('animalIds');
    setAnimalIds((current) => {
      if (current.includes(id)) return current.filter((a) => a !== id);
      if (current.length >= POST_MAX_ANIMALS) {
        setErrors((e) => ({
          ...e,
          animalIds: t('social.composer.errors.animalIdsMax', { max: POST_MAX_ANIMALS }),
        }));
        return current;
      }
      return [...current, id];
    });
  };

  const onToggleLocation = (value: boolean) => {
    setIncludeLocation(value);
    if (value && !location.coords) void location.request();
  };

  const submit = () => {
    setApiError(null);
    const parsed = createPostBodySchema.safeParse({
      caption,
      animalIds,
      photoIds: uploads.photos.map((p) => p.id),
      visibility,
      location: includeLocation && location.coords ? location.coords : undefined,
    });
    if (!parsed.success) {
      const next: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === 'animalIds') {
          next.animalIds =
            issue.code === 'too_big'
              ? t('social.composer.errors.animalIdsMax', { max: POST_MAX_ANIMALS })
              : t('social.composer.errors.animalIds');
        } else if (field === 'photoIds') {
          next.photoIds = t('social.composer.errors.photoIds');
        } else if (field === 'caption') {
          next.caption = t('social.composer.errors.caption', { max: POST_CAPTION_MAX });
        }
      }
      setErrors(next);
      return;
    }
    create.mutate(parsed.data, {
      onSuccess: (post) => router.replace(`/posts/${post.id}`),
      onError: (err) => {
        const generic = t('social.composer.errors.generic');
        if (!(err instanceof ApiClientError)) return setApiError(generic);
        setApiError(
          t(`social.composer.errors.${err.code}`, {
            defaultValue: t(`errors.${err.code}`, { defaultValue: generic }),
          }),
        );
      },
    });
  };

  const submitting = create.isPending;
  const disabled = submitting || uploads.uploading;
  const showLocationCard = includeLocation && location.status !== 'idle';

  return (
    <FormScreen>
      <Section
        title={t('social.composer.animals')}
        hint={t('social.composer.animalsHint', { max: POST_MAX_ANIMALS })}
        error={errors.animalIds}
      >
        <View style={styles.chips}>
          {animals.map((animal) => (
            <Chip
              key={animal.id}
              label={animal.name}
              selected={animalIds.includes(animal.id)}
              onPress={() => toggleAnimal(animal.id)}
              disabled={submitting}
            />
          ))}
        </View>
      </Section>

      <Section
        title={t('social.composer.photos')}
        hint={t('social.composer.photosHint', { max: POST_MAX_PHOTOS })}
        error={errors.photoIds}
      >
        {uploads.permissionPrompt ? (
          <View
            style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
            accessibilityRole="alert"
          >
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              {t('animals.photos.permissionTitle')}
            </Text>
            <Text style={[styles.cardBody, { color: colors.muted }]}>
              {uploads.permissionPrompt === 'blocked'
                ? t('animals.photos.permissionBlockedBody')
                : t('animals.photos.permissionBody')}
            </Text>
            <View style={styles.row}>
              <Button
                label={t('common.cancel')}
                variant="secondary"
                onPress={uploads.dismissPermission}
                style={styles.flex}
              />
              <Button
                label={
                  uploads.permissionPrompt === 'blocked'
                    ? t('animals.photos.permissionOpenSettings')
                    : t('animals.photos.permissionContinue')
                }
                onPress={() => void uploads.confirmPermission()}
                style={styles.flex}
              />
            </View>
          </View>
        ) : null}
        <PhotoGrid
          tiles={uploads.tiles}
          max={POST_MAX_PHOTOS}
          onAdd={() => {
            clearError('photoIds');
            void uploads.add();
          }}
          onRemove={uploads.remove}
          onRetry={uploads.retry}
          disabled={submitting}
          labels={{
            add: t('animals.photos.add'),
            remove: t('animals.photos.remove'),
            retry: t('animals.photos.retry'),
            uploading: t('animals.photos.uploading'),
            failed: t('animals.photos.failed'),
            tile: (index, total) => t('animals.photos.gallery', { index, total }),
          }}
        />
      </Section>

      <TextArea
        label={t('social.composer.caption')}
        value={caption}
        onChangeText={(text) => {
          clearError('caption');
          setCaption(text);
        }}
        placeholder={t('social.composer.captionPlaceholder')}
        maxLength={POST_CAPTION_MAX}
        counter={t('social.composer.counter', { count: caption.length, max: POST_CAPTION_MAX })}
        error={errors.caption}
        editable={!submitting}
      />

      <Section
        title={t('social.composer.visibility')}
        hint={
          visibility === 'PUBLIC'
            ? t('social.composer.publicHint')
            : t('social.composer.followersHint')
        }
      >
        <View style={styles.chips}>
          <Chip
            label={t('social.composer.public')}
            selected={visibility === 'PUBLIC'}
            onPress={() => setVisibility('PUBLIC')}
            disabled={submitting}
          />
          <Chip
            label={t('social.composer.followers')}
            selected={visibility === 'FOLLOWERS'}
            onPress={() => setVisibility('FOLLOWERS')}
            disabled={submitting}
          />
        </View>
      </Section>

      <View style={styles.switchRow}>
        <View style={styles.flex}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            {t('social.composer.location')}
          </Text>
          <Text style={[styles.hint, { color: colors.muted }]}>
            {t('social.composer.locationHint')}
          </Text>
          {includeLocation && location.status === 'granted' ? (
            <Text style={[styles.hint, { color: colors.success }]}>
              {t('social.composer.locationReady')}
            </Text>
          ) : null}
        </View>
        <Switch
          value={includeLocation}
          onValueChange={onToggleLocation}
          disabled={submitting}
          accessibilityLabel={t('social.composer.location')}
          trackColor={{ true: colors.primary, false: colors.border }}
          thumbColor={colors.surface}
        />
      </View>
      {showLocationCard ? (
        <LocationCard
          location={location}
          idleBody={t('social.composer.locationHint')}
          onDismiss={() => setIncludeLocation(false)}
        />
      ) : null}

      {apiError ? <Notice kind="error" text={apiError} /> : null}
      {uploads.uploading ? <Notice kind="info" text={t('social.composer.uploadingHint')} /> : null}

      <Button
        label={t('social.composer.submit')}
        onPress={submit}
        disabled={disabled}
        loading={submitting}
      />
    </FormScreen>
  );
}

function Section({
  title,
  hint,
  error,
  children,
}: {
  title: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: colors.text }]}>{title}</Text>
      {children}
      {error ? (
        <Text accessibilityLiveRegion="polite" style={[styles.hint, { color: colors.danger }]}>
          {error}
        </Text>
      ) : hint ? (
        <Text style={[styles.hint, { color: colors.muted }]}>{hint}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  sectionTitle: { fontSize: 15, fontWeight: '600' },
  hint: { fontSize: 13, lineHeight: 18 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  card: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
  cardTitle: { fontSize: 16, fontWeight: '700' },
  cardBody: { fontSize: 14, lineHeight: 20 },
  row: { flexDirection: 'row', gap: spacing.sm },
  flex: { flex: 1 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: MIN_TOUCH,
  },
});
