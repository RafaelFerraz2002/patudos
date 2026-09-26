import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';
import { MIN_TOUCH, spacing, useTheme } from '@/theme';
import { Button } from './Button';

export interface PostGridItem {
  id: string;
  /** Thumb URL of the cover photo; null when the post has no ready photo. */
  uri: string | null;
  multiPhoto: boolean;
}

interface Props {
  /** Already chunked into rows (see features/animals/posts-grid.ts); `null` pads the last row. */
  rows: (PostGridItem | null)[][];
  onPress: (id: string) => void;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
  labels: {
    /** e.g. "Publicação 3 de 12". */
    tile: (index: number, total: number) => string;
    multiPhoto: string;
    loadMore: string;
  };
}

const GAP = 2;

/**
 * Square thumbnail grid for posts. Plain views (not a FlatList) so it can sit inside a ScrollView;
 * pagination is an explicit "load more" button so screen readers reach it.
 */
export function PostGrid({ rows, onPress, hasMore, loadingMore, onLoadMore, labels }: Props) {
  const { colors } = useTheme();
  const total = rows.reduce((n, row) => n + row.filter(Boolean).length, 0);

  return (
    <View style={styles.grid} accessibilityRole="list">
      {rows.map((row, rowIndex) => (
        <View key={rowIndex} style={styles.row}>
          {row.map((item, col) => {
            if (!item) return <View key={`pad-${col}`} style={styles.tile} />;
            // Rows are full except the last, so the 1-based position is arithmetic.
            const label = labels.tile(rowIndex * row.length + col + 1, total);
            return (
              <Pressable
                key={item.id}
                accessibilityRole="imagebutton"
                accessibilityLabel={item.multiPhoto ? `${label}. ${labels.multiPhoto}` : label}
                onPress={() => onPress(item.id)}
                style={({ pressed }) => [
                  styles.tile,
                  { backgroundColor: colors.border, opacity: pressed ? 0.8 : 1 },
                ]}
              >
                {item.uri ? (
                  <Image
                    source={{ uri: item.uri }}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                    transition={150}
                    accessibilityElementsHidden
                  />
                ) : (
                  <View style={styles.noPhoto}>
                    <Ionicons name="image-outline" size={28} color={colors.muted} />
                  </View>
                )}
                {item.multiPhoto ? (
                  <View style={styles.badge} accessibilityElementsHidden>
                    <Ionicons name="copy" size={16} color="#FFFFFF" />
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ))}
      {hasMore && onLoadMore ? (
        <Button
          label={labels.loadMore}
          variant="secondary"
          onPress={onLoadMore}
          loading={loadingMore}
          style={styles.loadMore}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { gap: GAP },
  row: { flexDirection: 'row', gap: GAP },
  tile: { flex: 1, aspectRatio: 1, minHeight: MIN_TOUCH, overflow: 'hidden' },
  noPhoto: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: spacing.xs + 2,
    right: spacing.xs + 2,
    padding: 3,
    borderRadius: 6,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  loadMore: { marginTop: spacing.md, marginHorizontal: spacing.md },
});
