import { Ionicons } from '@expo/vector-icons';
import { type Sighting } from '@patudos/shared';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { formatRelativeTime } from '@/features/posts/time';
import { radius, spacing, useTheme } from '@/theme';

const THUMB = 64;

interface Props {
  sighting: Sighting;
  /** Position on the trail map (1-based, oldest first); null when sent without a location. */
  step: number | null;
  /** Alert owner, reporter with an account: "Enviar mensagem" opens the chat with them. */
  onMessage?: () => void;
  messagePending?: boolean;
  /** Opened from a push on this sighting (`?focus=`): outlined until the screen is left. */
  focused?: boolean;
}

/** Tinted background of the "Está comigo" rows and card (8 % of the success colour). */
export function haveItTint(success: string): string {
  return `${success}14`;
}

/**
 * One sighting: trail number, kind, when, who, note, photo, a message button (owner, signed-in
 * reporter) and — for HAVE_IT — a call button. HAVE_IT rows ("Está comigo") stand out: a hand
 * icon instead of the trail number, a success border and a tinted background.
 */
export function SightingRow({ sighting, step, onMessage, messagePending, focused }: Props) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const when = formatRelativeTime(sighting.seenAt, new Date(), i18n.language, t);
  const who = sighting.reporter?.displayName ?? t('sightings.item.anonymous');
  const phone = sighting.contactPhone;
  const haveIt = sighting.kind === 'HAVE_IT';

  return (
    <View
      testID={`sighting-row-${sighting.kind}`}
      accessibilityState={{ selected: !!focused }}
      style={[
        styles.row,
        haveIt
          ? { backgroundColor: haveItTint(colors.success), borderColor: colors.success }
          : { backgroundColor: colors.surface, borderColor: colors.border },
        focused && { borderColor: colors.primary, borderWidth: 2 },
      ]}
    >
      <View style={styles.header} accessible>
        {haveIt ? (
          <View style={[styles.step, { borderColor: colors.success }]}>
            <Ionicons
              name="hand-left-outline"
              size={16}
              color={colors.success}
              accessibilityElementsHidden
            />
          </View>
        ) : (
          <View
            style={[styles.step, { borderColor: step === null ? colors.border : colors.primary }]}
          >
            <Text
              style={[styles.stepText, { color: step === null ? colors.muted : colors.primary }]}
            >
              {step ?? '–'}
            </Text>
          </View>
        )}
        <View style={styles.flex}>
          <Text style={[styles.title, { color: colors.text }]}>
            {t(`sightings.kind.${sighting.kind}`)} · {when}
          </Text>
          <Text style={[styles.meta, { color: colors.muted }]}>
            {!sighting.locationProvided
              ? `${who} · ${t('sightings.item.noLocation')}`
              : sighting.approximate
                ? `${who} · ${t('sightings.item.approximate')}`
                : who}
          </Text>
        </View>
      </View>
      {sighting.note || sighting.photo ? (
        <View style={styles.body}>
          {sighting.note ? (
            <Text style={[styles.note, { color: colors.text }]}>{sighting.note}</Text>
          ) : (
            <View style={styles.flex} />
          )}
          {sighting.photo ? (
            <Image
              source={{ uri: sighting.photo.thumb.url }}
              style={[styles.thumb, { backgroundColor: colors.border }]}
              contentFit="cover"
              accessible
              accessibilityLabel={t('alerts.detail.photoLabel')}
            />
          ) : null}
        </View>
      ) : null}
      {sighting.reporter && onMessage ? (
        <Button
          testID="sighting-message"
          label={t('sightings.item.sendMessage')}
          variant="secondary"
          onPress={onMessage}
          loading={messagePending}
        />
      ) : null}
      {phone ? (
        <Button
          label={t('sightings.item.callNumber', { phone })}
          variant="secondary"
          onPress={() => void Linking.openURL(`tel:${phone.replace(/\s+/g, '')}`)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  step: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { fontSize: 13, fontWeight: '800' },
  flex: { flex: 1 },
  title: { fontSize: 15, fontWeight: '700' },
  meta: { fontSize: 13 },
  body: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  note: { flex: 1, fontSize: 15, lineHeight: 21 },
  thumb: { width: THUMB, height: THUMB, borderRadius: radius.sm },
});
