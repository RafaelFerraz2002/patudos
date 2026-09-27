import { type QrInfo } from '@patudos/shared';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';
import { useQrPng } from './queries';

const SIZE = 240;

interface Props {
  animalId: string;
  animalName: string;
  info: QrInfo;
  onShareLink: () => void;
}

/**
 * The QR image (downloaded with the bearer into the cache directory and shown from the local
 * file, never from the API URL) and the public URL it encodes, with a share button.
 */
export function QrPreview({ animalId, animalName, info, onShareLink }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const png = useQrPng(animalId, info);

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.imageBox}>
        {png.data ? (
          <Image
            testID="qr-image"
            source={{ uri: png.data }}
            style={styles.image}
            contentFit="contain"
            accessible
            accessibilityLabel={t('qr.imageLabel', { name: animalName })}
          />
        ) : png.isError ? (
          <View style={styles.imageError}>
            <Text style={[styles.errorText, { color: colors.danger }]}>{t('qr.imageError')}</Text>
            <Button
              label={t('common.retry')}
              variant="secondary"
              onPress={() => void png.refetch()}
            />
          </View>
        ) : (
          <ActivityIndicator
            color={colors.primary}
            accessibilityLabel={t('common.loading')}
            size="large"
          />
        )}
      </View>
      <View style={styles.urlRow}>
        <Text
          testID="qr-url"
          selectable
          style={[styles.url, { color: colors.text }]}
          numberOfLines={2}
        >
          {info.url}
        </Text>
        <IconButton
          icon="share-outline"
          accessibilityLabel={t('qr.shareLink')}
          onPress={onShareLink}
          color={colors.primary}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.md,
    alignItems: 'center',
  },
  imageBox: {
    width: SIZE,
    height: SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    // The QR must stay black on white in dark mode too, or scanners struggle.
    backgroundColor: '#FFFFFF',
    borderRadius: radius.sm,
  },
  image: { width: SIZE, height: SIZE },
  imageError: { padding: spacing.md, gap: spacing.sm, alignItems: 'center' },
  errorText: { fontSize: 14, textAlign: 'center' },
  urlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    alignSelf: 'stretch',
    minHeight: MIN_TOUCH,
  },
  url: { flex: 1, fontSize: 14 },
});
