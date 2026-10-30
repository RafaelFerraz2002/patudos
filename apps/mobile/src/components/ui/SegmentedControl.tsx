import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';

export interface Segment<K extends string> {
  key: K;
  label: string;
}

interface Props<K extends string> {
  segments: readonly Segment<K>[];
  value: K;
  onChange: (key: K) => void;
  accessibilityLabel: string;
  /** E2E selector prefix: each segment gets `${testID}-${key}`. */
  testID?: string;
  /** Dimmed and not pressable (announced as disabled). */
  disabled?: boolean;
}

/** Two-or-more way switch (tabs inside a screen). Each segment is a ≥ 44 pt tab. */
export function SegmentedControl<K extends string>({
  segments,
  value,
  onChange,
  accessibilityLabel,
  testID,
  disabled = false,
}: Props<K>) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.track,
        {
          backgroundColor: colors.surface,
          borderColor: colors.borderStrong,
          opacity: disabled ? 0.5 : 1,
        },
      ]}
    >
      {segments.map((segment) => {
        const selected = segment.key === value;
        return (
          <Pressable
            key={segment.key}
            testID={testID ? `${testID}-${segment.key}` : undefined}
            accessibilityRole="tab"
            accessibilityLabel={segment.label}
            accessibilityState={{ selected, disabled }}
            disabled={disabled}
            onPress={() => onChange(segment.key)}
            style={({ pressed }) => [
              styles.segment,
              {
                backgroundColor: selected ? colors.primary : 'transparent',
                opacity: pressed ? 0.8 : 1,
              },
            ]}
          >
            <Text
              style={[styles.label, { color: selected ? colors.onPrimary : colors.text }]}
              numberOfLines={1}
            >
              {segment.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    borderRadius: radius.md,
    borderWidth: 1,
    padding: 3,
    gap: 3,
  },
  segment: {
    flex: 1,
    minHeight: MIN_TOUCH,
    borderRadius: radius.md - 3,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  label: { fontSize: 15, fontWeight: '600' },
});
