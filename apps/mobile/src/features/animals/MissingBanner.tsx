import { Ionicons } from '@expo/vector-icons';
import { type AnimalActiveAlert } from '@patudos/shared';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { AlertStatusBadge } from '@/features/alerts/AlertStatusBadge';
import { radius, spacing, useTheme } from '@/theme';

/** "28 de outubro" (day and month in the app language). */
export function formatMissingSince(iso: string, locale: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

interface Props {
  alert: AnimalActiveAlert;
  animalName: string;
  isOwner: boolean;
}

/**
 * Animal profile while it is lost (an ACTIVE alert), for everyone: the "Desaparecido" badge,
 * since when, and the way into the alert — "Vi este animal" first for everyone but the owner.
 */
export function MissingBanner({ alert, animalName, isOwner }: Props) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const since = t('animals.detail.missingSince', {
    when: formatMissingSince(alert.lastSeenAt, i18n.language),
  });
  const openAlert = () => router.push({ pathname: '/alerts/[id]', params: { id: alert.id } });

  return (
    <View
      testID="animal-missing-banner"
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.danger }]}
    >
      <View
        style={styles.header}
        accessible
        accessibilityLabel={`${t('alerts.status.ACTIVE')}, ${since}`}
      >
        <Ionicons
          name="alert-circle-outline"
          size={24}
          color={colors.danger}
          accessibilityElementsHidden
        />
        <View style={styles.flex}>
          <AlertStatusBadge status="ACTIVE" />
          <Text style={[styles.since, { color: colors.text }]}>{since}</Text>
        </View>
      </View>
      {isOwner ? null : (
        <>
          <Text style={[styles.body, { color: colors.muted }]}>
            {t('animals.detail.missingBody')}
          </Text>
          <Button
            testID="animal-missing-saw-it"
            label={t('alerts.detail.iSawIt')}
            onPress={() =>
              router.push({ pathname: '/alerts/[id]/sighting', params: { id: alert.id } })
            }
          />
        </>
      )}
      <Button
        testID="animal-missing-open"
        label={t('animals.detail.missingOpen')}
        variant={isOwner ? 'primary' : 'secondary'}
        onPress={openAlert}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 2, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1, gap: spacing.xs },
  since: { fontSize: 17, fontWeight: '700' },
  body: { fontSize: 15, lineHeight: 21 },
});
