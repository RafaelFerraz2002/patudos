import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { Marker } from 'react-native-maps';
import { MIN_TOUCH, useTheme } from '@/theme';

interface Props {
  lat: number;
  lng: number;
  count: number;
  onPress: () => void;
}

/** Group of nearby items: a count pill; tapping zooms in until the group splits. */
export function ClusterMarker({ lat, lng, count, onPress }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const label = t('map.clusterLabel', { count });
  return (
    <Marker
      coordinate={{ latitude: lat, longitude: lng }}
      onPress={onPress}
      tracksViewChanges={false}
      accessibilityLabel={label}
      anchor={{ x: 0.5, y: 0.5 }}
    >
      <View
        style={[styles.pill, { backgroundColor: colors.text, borderColor: colors.surface }]}
        accessibilityLabel={label}
      >
        <Text style={[styles.count, { color: colors.surface }]}>{count}</Text>
      </View>
    </Marker>
  );
}

const styles = StyleSheet.create({
  pill: {
    minWidth: MIN_TOUCH,
    height: MIN_TOUCH,
    paddingHorizontal: 10,
    borderRadius: MIN_TOUCH / 2,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  count: { fontSize: 16, fontWeight: '700' },
});
