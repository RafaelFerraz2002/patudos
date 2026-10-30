import { Ionicons } from '@expo/vector-icons';
import { type MapItem } from '@patudos/shared';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { VerifiedBadge } from '@/components/ui/VerifiedBadge';
import { formatRelativeTime } from '@/features/posts/time';
import { radius, spacing, useTheme } from '@/theme';
import { mapItemRoute } from './clusters';
import { mapItemTitle } from './map-item';
import { typeColor } from './type-color';

const THUMB = 64;

interface Props {
  item: MapItem;
  onClose: () => void;
}

/** Bottom card for the selected marker: photo, title, type, when, and a link to the detail. */
export function MapItemCard({ item, onClose }: Props) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const route = mapItemRoute(item);
  const tint = typeColor(item.type, colors);
  const isOrg = item.type === 'ORG';

  return (
    <View
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
      accessibilityLiveRegion="polite"
    >
      <View style={styles.row}>
        {item.thumb ? (
          <Image
            source={{ uri: item.thumb.url }}
            style={[styles.thumb, { backgroundColor: colors.border }]}
            contentFit="cover"
            accessibilityElementsHidden
          />
        ) : (
          <View style={[styles.thumb, styles.placeholder, { backgroundColor: colors.background }]}>
            <Ionicons
              name={isOrg ? 'business' : 'paw'}
              size={26}
              color={isOrg ? colors.verified : colors.muted}
              accessibilityElementsHidden
            />
          </View>
        )}
        <View style={styles.body}>
          <View style={styles.titleRow}>
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
              {mapItemTitle(item, t)}
            </Text>
            {isOrg ? <VerifiedBadge variant="compact" /> : null}
          </View>
          <View style={[styles.typePill, { borderColor: tint }]}>
            <View style={[styles.dot, isOrg && styles.square, { backgroundColor: tint }]} />
            <Text style={[styles.typeText, { color: colors.text }]}>
              {t(`map.type${item.type}`)}
            </Text>
          </View>
          <Text style={[styles.meta, { color: colors.muted }]}>
            {isOrg && item.orgKind
              ? t(`org.kind.${item.orgKind}`)
              : formatRelativeTime(item.at, new Date(), i18n.language, t)}
          </Text>
        </View>
        <IconButton icon="close" accessibilityLabel={t('map.closeCard')} onPress={onClose} />
      </View>
      {route ? (
        <Button
          label={
            isOrg
              ? t('org.statusScreen.viewProfile')
              : item.type === 'FOUND'
                ? t('map.openFound')
                : t('map.openAlert')
          }
          onPress={() => router.push(route)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    margin: spacing.md,
    padding: spacing.md,
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.lg,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 6,
  },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  thumb: { width: THUMB, height: THUMB, borderRadius: radius.sm },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, gap: spacing.xs },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  title: { fontSize: 17, fontWeight: '700', flexShrink: 1 },
  typePill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderWidth: 1,
    borderRadius: radius.lg,
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  square: { borderRadius: 2 },
  typeText: { fontSize: 13, fontWeight: '600' },
  meta: { fontSize: 14 },
});
