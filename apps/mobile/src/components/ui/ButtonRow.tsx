import { Children, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { spacing } from '@/theme';

/** Above this system font scale, two half-width buttons no longer fit their labels. */
export const STACK_FONT_SCALE = 1.2;

/**
 * Two (or more) buttons side by side, sharing the width; stacked full-width when the system
 * font scale is above 1.2, so "Cartaz para imprimir" never wraps against the edges (DES-12).
 */
export function ButtonRow({ children }: { children: ReactNode }) {
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale > STACK_FONT_SCALE;
  return (
    <View testID="button-row" style={[styles.row, stacked && styles.stacked]}>
      {Children.toArray(children).map((child, index) => (
        <View key={index} style={stacked ? undefined : styles.cell}>
          {child}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm },
  stacked: { flexDirection: 'column' },
  cell: { flex: 1 },
});
