import { MAP_ITEM_TYPES, type MapItemType, SPECIES } from '@patudos/shared';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Chip } from '@/components/ui/Chip';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';
import { useMapStore } from './map-store';
import { typeColor } from './type-color';

/**
 * Overlay at the top of the map: one horizontal row with the type toggles (each in its marker
 * colour, so no separate legend) and then the species filter (DES-11).
 */
export function MapFilters() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const types = useMapStore((s) => s.types);
  const species = useMapStore((s) => s.species);
  const toggleType = useMapStore((s) => s.toggleType);
  const setSpecies = useMapStore((s) => s.setSpecies);

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      style={styles.container}
      accessibilityLabel={t('map.filters')}
    >
      {MAP_ITEM_TYPES.map((type) => {
        const on = types.includes(type);
        return (
          <TypeChip
            key={type}
            type={type}
            label={t(`map.type${type}`)}
            selected={on}
            // The last type left on cannot be turned off.
            disabled={on && types.length === 1}
            onPress={() => toggleType(type)}
          />
        );
      })}
      <View style={[styles.divider, { backgroundColor: colors.borderStrong }]} />
      <Chip
        label={t('map.allSpecies')}
        selected={species === null}
        onPress={() => setSpecies(null)}
      />
      {SPECIES.map((code) => (
        <Chip
          key={code}
          label={t(`animals.species.${code}`)}
          selected={species === code}
          onPress={() => setSpecies(code)}
        />
      ))}
    </ScrollView>
  );
}

/** A type toggle in its marker colour: filled when shown, a coloured dot when hidden. */
function TypeChip({
  type,
  label,
  selected,
  disabled,
  onPress,
}: {
  type: MapItemType;
  label: string;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const color = typeColor(type, colors);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? color : colors.surface,
          borderColor: selected ? color : colors.borderStrong,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      <View
        style={[
          styles.dot,
          // Same shape as the marker: organizations are squares (not told apart by colour alone).
          type === 'ORG' && styles.square,
          { backgroundColor: selected ? colors.surface : color, borderColor: colors.surface },
        ]}
      />
      <Text style={[styles.label, { color: selected ? colors.surface : colors.text }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 0, paddingTop: spacing.sm },
  row: { gap: spacing.sm, paddingHorizontal: spacing.md, alignItems: 'center' },
  divider: { width: 1, height: MIN_TOUCH - spacing.md },
  chip: {
    minHeight: MIN_TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  square: { borderRadius: 2 },
  label: { fontSize: 15, fontWeight: '600' },
});
