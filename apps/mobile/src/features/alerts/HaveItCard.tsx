import { Ionicons } from '@expo/vector-icons';
import { type Sighting } from '@patudos/shared';
import { useTranslation } from 'react-i18next';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { TextLink } from '@/components/ui/TextLink';
import { formatRelativeTime } from '@/features/posts/time';
import { radius, spacing, useTheme } from '@/theme';
import { haveItTint } from './SightingRow';

interface Props {
  /** The newest HAVE_IT sighting ("Está comigo", web or collar QR find). */
  sighting: Sighting;
  animalName: string;
  /** How many HAVE_IT sightings the alert has (this one included). */
  count: number;
  /** Signed-in reporter: opens the chat with them. */
  onMessage: () => void;
  messagePending?: boolean;
  /** Scrolls to the "Está comigo" rows of the list. */
  onSeeAll: () => void;
  /** "Já tratei": unpins this one (the next untreated one, if any, takes its place). */
  onHandled: () => void;
  /** The finder gave a location: opens it in the maps app. */
  onOpenMap?: () => void;
}

/** The most recently reported HAVE_IT sighting not marked "Já tratei", or null. */
export function latestHaveIt(
  sightings: readonly Sighting[],
  handled: readonly string[] = [],
): Sighting | null {
  let latest: Sighting | null = null;
  for (const s of sightings) {
    if (s.kind !== 'HAVE_IT' || handled.includes(s.id)) continue;
    if (!latest || s.createdAt > latest.createdAt) latest = s;
  }
  return latest;
}

/**
 * Owner, ACTIVE alert: "Alguém diz ter o Bolinhas" pinned at the top of the alert with the
 * newest untreated "Está comigo" — the most actionable news there is — and the ways to reach
 * them: "Ligar" (primary) when they left a phone, "Enviar mensagem" when they have an account,
 * "Abrir no mapa" when they said where the animal is. "Já tratei" unpins it.
 */
export function HaveItCard({
  sighting,
  animalName,
  count,
  onMessage,
  messagePending,
  onSeeAll,
  onHandled,
  onOpenMap,
}: Props) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const when = formatRelativeTime(sighting.createdAt, new Date(), i18n.language, t);
  const who = sighting.reporter?.displayName ?? t('sightings.item.anonymous');
  const phone = sighting.contactPhone;

  return (
    <View
      testID="alert-have-it-card"
      style={[
        styles.card,
        { backgroundColor: haveItTint(colors.success), borderColor: colors.success },
      ]}
    >
      <View style={styles.header} accessible>
        <Ionicons
          name="hand-left-outline"
          size={24}
          color={colors.success}
          accessibilityElementsHidden
        />
        <View style={styles.flex}>
          <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
            {t('alerts.detail.haveItCardTitle', { name: animalName })}
          </Text>
          <Text style={[styles.meta, { color: colors.muted }]}>
            {t('alerts.detail.haveItCardMeta', { who, when })}
          </Text>
        </View>
      </View>
      {sighting.note ? (
        <Text style={[styles.note, { color: colors.text }]}>{sighting.note}</Text>
      ) : null}
      {phone ? (
        <Button
          testID="have-it-call"
          label={t('sightings.item.callNumber', { phone })}
          // No telephony (a tablet): nothing to do, never an unhandled rejection.
          onPress={() =>
            void Linking.openURL(`tel:${phone.replace(/\s+/g, '')}`).catch(() => undefined)
          }
        />
      ) : null}
      {sighting.reporter ? (
        <Button
          testID="have-it-message"
          label={t('sightings.item.sendMessage')}
          variant={phone ? 'secondary' : 'primary'}
          onPress={onMessage}
          loading={messagePending}
        />
      ) : null}
      {onOpenMap ? (
        <Button
          testID="have-it-map"
          label={t('common.openInMaps')}
          variant="secondary"
          onPress={onOpenMap}
        />
      ) : null}
      <TextLink label={t('alerts.detail.haveItSeeAll', { count })} onPress={onSeeAll} />
      <TextLink
        testID="have-it-handled"
        label={t('alerts.detail.haveItHandled')}
        onPress={onHandled}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: spacing.md,
    borderWidth: 2,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
  title: { fontSize: 18, fontWeight: '800' },
  meta: { fontSize: 14 },
  note: { fontSize: 16, lineHeight: 22 },
});
