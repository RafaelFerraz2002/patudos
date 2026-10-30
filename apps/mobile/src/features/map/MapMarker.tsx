import { type MapItem } from '@patudos/shared';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { Marker } from 'react-native-maps';
import { MIN_TOUCH, useTheme } from '@/theme';
import { mapItemTitle } from './map-item';
import { typeColor } from './type-color';

const DOT = 22;

interface Props {
  item: MapItem;
  selected: boolean;
  onPress: (item: MapItem) => void;
}

/**
 * One alert / found animal / sighting (a dot) or organization (a rounded square), coloured by
 * type inside a 44 pt touch target.
 */
export function MapMarker({ item, selected, onPress }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const label = t('map.markerLabel', {
    title: mapItemTitle(item, t),
    type: t(`map.type${item.type}`),
  });
  return (
    <Marker
      coordinate={{ latitude: item.lat, longitude: item.lng }}
      onPress={() => onPress(item)}
      tracksViewChanges={false}
      accessibilityLabel={label}
      anchor={{ x: 0.5, y: 0.5 }}
    >
      <View style={styles.target} accessibilityLabel={label}>
        <View
          style={[
            styles.dot,
            // A square for organizations: places, not animals (and not only told apart by colour).
            item.type === 'ORG' && styles.square,
            {
              backgroundColor: typeColor(item.type, colors),
              borderColor: selected ? colors.text : colors.surface,
              borderWidth: selected ? 3 : 2,
            },
          ]}
        />
      </View>
    </Marker>
  );
}

const styles = StyleSheet.create({
  target: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2 },
  square: { borderRadius: 6 },
});
