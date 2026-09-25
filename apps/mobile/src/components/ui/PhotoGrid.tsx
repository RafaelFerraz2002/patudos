import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';

export type PhotoTileStatus = 'uploading' | 'ready' | 'error';

export interface PhotoTile {
  key: string;
  /** Local or remote URI to preview. */
  uri: string;
  status: PhotoTileStatus;
  /** 0–1 while uploading. */
  progress?: number;
}

interface Props {
  tiles: PhotoTile[];
  max: number;
  onAdd: () => void;
  onRemove: (key: string) => void;
  onRetry: (key: string) => void;
  disabled?: boolean;
  labels: {
    add: string;
    remove: string;
    retry: string;
    uploading: string;
    failed: string;
    /** e.g. "Foto {{index}} de {{total}}" already interpolated by the caller. */
    tile: (index: number, total: number) => string;
  };
}

const COLUMNS = 3;

/** 3-column grid of photo tiles with an "add" tile, per-tile spinner and retry/remove controls. */
export function PhotoGrid({ tiles, max, onAdd, onRemove, onRetry, disabled, labels }: Props) {
  const { colors } = useTheme();
  const canAdd = tiles.length < max && !disabled;

  return (
    <View style={styles.grid} accessibilityRole="list">
      {tiles.map((tile, index) => (
        <View
          key={tile.key}
          style={[styles.tile, { backgroundColor: colors.surface, borderColor: colors.border }]}
          accessibilityLabel={labels.tile(index + 1, tiles.length)}
        >
          <Image
            source={{ uri: tile.uri }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={150}
            accessibilityLabel={labels.tile(index + 1, tiles.length)}
          />
          {tile.status === 'uploading' ? (
            <View style={[styles.overlay, { backgroundColor: 'rgba(0,0,0,0.45)' }]}>
              <ActivityIndicator color="#FFFFFF" accessibilityLabel={labels.uploading} />
              {typeof tile.progress === 'number' ? (
                <Text style={styles.progress}>{Math.round(tile.progress * 100)}%</Text>
              ) : null}
            </View>
          ) : null}
          {tile.status === 'error' ? (
            <View style={[styles.overlay, { backgroundColor: 'rgba(0,0,0,0.55)' }]}>
              <Text style={styles.failed}>{labels.failed}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={labels.retry}
                onPress={() => onRetry(tile.key)}
                disabled={disabled}
                style={styles.retry}
              >
                <Ionicons name="refresh" size={24} color="#FFFFFF" />
              </Pressable>
            </View>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={labels.remove}
            onPress={() => onRemove(tile.key)}
            disabled={disabled}
            hitSlop={8}
            style={[styles.remove, { backgroundColor: colors.surface }]}
          >
            <Ionicons name="close" size={18} color={colors.text} />
          </Pressable>
        </View>
      ))}
      {tiles.length < max ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={labels.add}
          accessibilityState={{ disabled: !canAdd }}
          disabled={!canAdd}
          onPress={onAdd}
          style={({ pressed }) => [
            styles.tile,
            styles.addTile,
            {
              borderColor: colors.primary,
              backgroundColor: colors.surface,
              opacity: !canAdd ? 0.5 : pressed ? 0.8 : 1,
            },
          ]}
        >
          <Ionicons name="add" size={32} color={colors.primary} accessibilityElementsHidden />
          <Text style={[styles.addLabel, { color: colors.primary }]}>{labels.add}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const GAP = spacing.sm;

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  tile: {
    // 3 columns; the parent's width minus two gaps, divided by three.
    width: `${100 / COLUMNS - 1.5}%`,
    aspectRatio: 1,
    borderRadius: radius.md,
    borderWidth: 1,
    overflow: 'hidden',
    minHeight: MIN_TOUCH * 2,
  },
  addTile: {
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    padding: spacing.xs,
  },
  addLabel: { fontSize: 12, fontWeight: '600', textAlign: 'center' },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  progress: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  failed: { color: '#FFFFFF', fontSize: 12, fontWeight: '600', textAlign: 'center' },
  retry: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  remove: {
    position: 'absolute',
    top: spacing.xs,
    right: spacing.xs,
    // 32 pt + 8 pt hit slop on every side = 48 pt effective target.
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
