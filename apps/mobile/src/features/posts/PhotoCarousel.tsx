import { type Photo } from '@patudos/shared';
import { Image } from 'expo-image';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, StyleSheet, View } from 'react-native';
import { spacing, useTheme } from '@/theme';

interface Props {
  photos: Photo[];
  /** Available width; the carousel is full-bleed inside the card. */
  width: number;
  /** Uses the `large` variant (detail) instead of `medium` (feed). */
  hiRes?: boolean;
  /** Caps the height (cover-cropped), e.g. to keep a form above the fold. */
  maxHeight?: number;
}

/** Portrait photos are clamped to 5:4 and landscape ones to 4:5 so cards stay scannable. */
export function carouselHeight(width: number, first: Photo | undefined): number {
  if (!first || width <= 0) return width;
  const ratio = first.medium.height / Math.max(1, first.medium.width);
  return Math.round(width * Math.min(1.25, Math.max(0.8, ratio)));
}

/** Horizontal, paged photo carousel with dots; each photo is labelled "Foto i de n". */
export function PhotoCarousel({ photos, width, hiRes, maxHeight }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [index, setIndex] = useState(0);
  const natural = carouselHeight(width, photos[0]);
  const height = maxHeight ? Math.min(natural, maxHeight) : natural;
  const total = photos.length;

  if (total === 0 || width <= 0) return <View style={{ width, height: width }} />;

  return (
    <View accessibilityLabel={t('social.post.photos')} accessibilityRole="list">
      <FlatList
        data={photos}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        keyExtractor={(p) => p.id}
        scrollEnabled={total > 1}
        onMomentumScrollEnd={(e) =>
          setIndex(
            Math.min(total - 1, Math.round(e.nativeEvent.contentOffset.x / Math.max(1, width))),
          )
        }
        getItemLayout={(_data, i) => ({ length: width, offset: width * i, index: i })}
        renderItem={({ item, index: i }) => (
          <Image
            source={{ uri: hiRes ? item.large.url : item.medium.url }}
            placeholder={{ uri: item.thumb.url }}
            style={{ width, height, backgroundColor: colors.border }}
            contentFit="cover"
            transition={150}
            accessible
            accessibilityLabel={t('social.post.photo', { index: i + 1, total })}
          />
        )}
      />
      {total > 1 ? (
        <View
          style={styles.dots}
          accessibilityLabel={t('social.post.photo', { index: index + 1, total })}
          accessibilityLiveRegion="polite"
        >
          {photos.map((p, i) => (
            <View
              key={p.id}
              style={[
                styles.dot,
                {
                  backgroundColor: i === index ? '#FFFFFF' : 'rgba(255,255,255,0.55)',
                  width: i === index ? 8 : 6,
                  height: i === index ? 8 : 6,
                },
              ]}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  dots: {
    position: 'absolute',
    bottom: spacing.sm + 2,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.xs + 1,
  },
  dot: {
    borderRadius: 4,
    // Outline so the dots stay visible on very light photos.
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 1,
    shadowOffset: { width: 0, height: 0 },
    elevation: 1,
  },
});
