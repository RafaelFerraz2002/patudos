import { type PublicQrPage } from '@patudos/shared';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { ApiClientError } from '@/api/client';
import { useSession } from '@/auth/session-store';
import { Button } from '@/components/ui/Button';
import { FormScreen } from '@/components/ui/FormScreen';
import { Notice } from '@/components/ui/Notice';
import { Screen } from '@/components/ui/Screen';
import { StateView } from '@/components/ui/StateView';
import { AlertCard } from '@/features/alerts/AlertCard';
import { breedName } from '@/features/animals/labels';
import { PhotoCarousel } from '@/features/posts/PhotoCarousel';
import { usePublicQr } from '@/features/qr/queries';
import { sexContext } from '@/i18n/sex-context';
import { QrFoundForm } from '@/features/qr/QrFoundForm';
import { radius, spacing, useTheme } from '@/theme';
import { UserName } from '@/components/ui/UserName';

/** Deep link of the collar QR (`patudos://q/<token>`, `https://<web>/q/<token>`). */
export default function PublicQrScreen() {
  const { t } = useTranslation();
  const { token } = useLocalSearchParams<{ token: string }>();
  const page = usePublicQr(token);
  const notFound =
    page.error instanceof ApiClientError &&
    (page.error.statusCode === 404 || page.error.code === 'QR_NOT_FOUND');

  return (
    <>
      <Stack.Screen options={{ title: page.data?.animal.name ?? t('qr.title') }} />
      <Screen>
        {page.isPending ? (
          <StateView kind="loading" title={t('common.loading')} />
        ) : page.isError ? (
          notFound ? (
            <StateView kind="error" icon="qr-code-outline" title={t('errors.QR_NOT_FOUND')} />
          ) : (
            <StateView
              kind="error"
              title={t('qr.loadError')}
              actionLabel={t('common.retry')}
              onAction={() => void page.refetch()}
            />
          )
        ) : (
          <PublicQrContent token={token} page={page.data} />
        )}
      </Screen>
    </>
  );
}

function PublicQrContent({ token, page }: { token: string; page: PublicQrPage }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const me = useSession((s) => s.user);
  const { animal, activeAlert } = page;
  const isOwner = me?.id === animal.owner.id;

  const rows: { label: string; value: string }[] = [
    {
      label: t('animals.detail.breed'),
      value: [
        t(`animals.species.${animal.species}`),
        animal.breed ? breedName(animal.breed, i18n.language) : t('animals.section.noBreed'),
      ].join(' · '),
    },
    { label: t('animals.detail.sex'), value: t(`animals.sex.${animal.sex}`) },
    { label: t('animals.detail.size'), value: t(`animals.size.${animal.size}`) },
    {
      label: t('animals.detail.colors'),
      value: animal.colors.map((c) => t(`animals.colors.${c}`)).join(', '),
    },
    ...(animal.distinctiveMarks
      ? [{ label: t('animals.detail.marks'), value: animal.distinctiveMarks }]
      : []),
  ];

  const details = (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      {rows.map((row, index) => (
        <View
          key={row.label}
          style={[
            styles.row,
            index > 0 && {
              borderTopWidth: StyleSheet.hairlineWidth,
              borderTopColor: colors.border,
            },
          ]}
          accessible
          accessibilityLabel={`${row.label}: ${row.value}`}
        >
          <Text style={[styles.rowLabel, { color: colors.muted }]}>{row.label}</Text>
          <Text style={[styles.rowValue, { color: colors.text }]}>{row.value}</Text>
        </View>
      ))}
    </View>
  );

  // Whoever reads the collar has the animal in front of them: a short photo, the name, and the
  // "Encontrei este animal" form straight away; the details come after it (DES-04).
  return (
    <FormScreen>
      {animal.photos.length > 0 ? (
        <View style={styles.photos}>
          <PhotoCarousel
            photos={animal.photos}
            width={width}
            maxHeight={Math.round(height * PHOTO_SHARE)}
            hiRes
          />
        </View>
      ) : null}

      <View style={styles.headerBlock}>
        <Text style={[styles.name, { color: colors.text }]} accessibilityRole="header">
          {animal.name}
        </Text>
        <UserName
          user={animal.owner}
          format={(name) => t('animals.detail.ownerLine', { name })}
          style={{ ...styles.owner, fontWeight: '400', color: colors.muted }}
          numberOfLines={2}
        />
      </View>

      {activeAlert ? (
        <Notice
          kind="info"
          text={t('qr.found.activeAlertBanner', {
            name: animal.name,
            context: sexContext(animal.sex),
          })}
        />
      ) : null}

      {isOwner ? (
        <Button
          label={t('qr.title')}
          variant="secondary"
          onPress={() => router.push({ pathname: '/animals/[id]/qr', params: { id: animal.id } })}
        />
      ) : (
        <QrFoundForm token={token} animalName={animal.name} />
      )}

      {activeAlert ? (
        <AlertCard
          alert={activeAlert}
          onPress={() => router.push({ pathname: '/alerts/[id]', params: { id: activeAlert.id } })}
        />
      ) : null}

      {details}
    </FormScreen>
  );
}

/** The photo takes at most this share of the window height. */
const PHOTO_SHARE = 0.4;

const styles = StyleSheet.create({
  // FormScreen pads its content; the carousel is full-bleed.
  photos: { marginHorizontal: -spacing.md, marginTop: -spacing.md },
  headerBlock: { gap: spacing.xs },
  name: { fontSize: 26, fontWeight: '800' },
  owner: { fontSize: 15 },
  card: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: spacing.md },
  row: { paddingVertical: spacing.sm + 2, gap: 2 },
  rowLabel: { fontSize: 13 },
  rowValue: { fontSize: 16, lineHeight: 22 },
});
