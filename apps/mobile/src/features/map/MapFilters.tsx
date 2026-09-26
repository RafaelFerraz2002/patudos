import { MAP_ITEM_TYPES, SPECIES } from '@patudos/shared';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Chip } from '@/components/ui/Chip';
import { radius, spacing, useTheme } from '@/theme';
import { useMapStore } from './map-store';
import { typeColor } from './type-color';

/** Overlay at the top of the map: type toggles, species filter and legend. */
export function MapFilters() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const types = useMapStore((s) => s.types);
  const species = useMapStore((s) => s.species);
  const toggleType = useMapStore((s) => s.toggleType);
  const setSpecies = useMapStore((s) => s.setSpecies);

  return (
    <View style={styles.container} pointerEvents="box-none">
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
        accessibilityLabel={t('map.types')}
      >
        {MAP_ITEM_TYPES.map((type) => {
          const on = types.includes(type);
          return (
            <Chip
              key={type}
              label={t(`map.type${type}`)}
              selected={on}
              // The last type left on cannot be turned off.
              disabled={on && types.length === 1}
              onPress={() => toggleType(type)}
            />
          );
        })}
      </ScrollView>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
        accessibilityLabel={t('map.species')}
      >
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
      <View
        style={[styles.legend, { backgroundColor: colors.surface, borderColor: colors.border }]}
        accessible
        accessibilityLabel={t('map.legend')}
      >
        {MAP_ITEM_TYPES.map((type) => (
          <View key={type} style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: typeColor(type, colors) }]} />
            <Text style={[styles.legendText, { color: colors.text }]}>{t(`map.type${type}`)}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.xs, paddingTop: spacing.sm },
  row: { gap: spacing.sm, paddingHorizontal: spacing.md },
  legend: {
    alignSelf: 'flex-start',
    marginHorizontal: spacing.md,
    flexDirection: 'row',
    gap: spacing.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    borderWidth: 1,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  legendDot: { width: 12, height: 12, borderRadius: 6 },
  legendText: { fontSize: 13 },
});
