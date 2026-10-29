import { Ionicons } from '@expo/vector-icons';
import { type QrScan } from '@patudos/shared';
import { useTranslation } from 'react-i18next';
import { Linking, Platform, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { formatRelativeTime } from '@/features/posts/time';
import { radius, spacing, useTheme } from '@/theme';

interface Props {
  scan: QrScan;
  /** The animal's ACTIVE alert, when there is one: shows "Ver no alerta". */
  onOpenAlert?: () => void;
  /** Signed-in scanner: "Enviar mensagem" opens (or reopens) the chat on this find. */
  onMessage?: () => void;
  messagePending?: boolean;
  /** Label of the pin when the exact location opens in the maps app. */
  animalName: string;
}

function openInMaps(lat: number, lng: number, label: string) {
  const url =
    Platform.OS === 'ios'
      ? `maps:?q=${encodeURIComponent(label)}&ll=${lat},${lng}`
      : `geo:${lat},${lng}?q=${encodeURIComponent(`${lat},${lng}(${label})`)}`;
  void Linking.openURL(url).catch(() => undefined);
}

/**
 * One find sent from the QR page (owner only): who and when, the message, a message button
 * (signed-in scanner), a call button and the exact location the finder shared.
 */
export function ScanRow({ scan, onOpenAlert, onMessage, messagePending, animalName }: Props) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const when = formatRelativeTime(scan.createdAt, new Date(), i18n.language, t);
  const who = scan.scanner?.displayName ?? t('qr.scanAnonymous');
  const phone = scan.contactPhone;

  return (
    <View
      testID="qr-scan-row"
      style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <View style={styles.header} accessible>
        <Ionicons
          name={scan.scanner ? 'person-circle-outline' : 'help-circle-outline'}
          size={28}
          color={colors.primary}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
        <View style={styles.flex}>
          <Text style={[styles.title, { color: colors.text }]}>{who}</Text>
          <Text style={[styles.meta, { color: colors.muted }]}>
            {phone ? `${when} · ${t('qr.scanWithContact')}` : when}
          </Text>
        </View>
      </View>
      {scan.message ? (
        <Text style={[styles.message, { color: colors.text }]}>{scan.message}</Text>
      ) : null}
      {scan.scanner && onMessage ? (
        <Button
          testID="qr-scan-message"
          label={t('qr.sendMessage')}
          onPress={onMessage}
          loading={messagePending}
        />
      ) : null}
      {phone ? (
        <Button
          label={t('qr.call', { phone })}
          variant="secondary"
          onPress={() => void Linking.openURL(`tel:${phone.replace(/\s+/g, '')}`)}
        />
      ) : null}
      {scan.location ? (
        <Button
          label={t('common.openInMaps')}
          variant="secondary"
          onPress={() => {
            if (scan.location) openInMaps(scan.location.lat, scan.location.lng, animalName);
          }}
        />
      ) : null}
      {onOpenAlert ? (
        <Button label={t('qr.openAlert')} variant="secondary" onPress={onOpenAlert} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
  title: { fontSize: 15, fontWeight: '700' },
  meta: { fontSize: 13 },
  message: { fontSize: 15, lineHeight: 21 },
});
