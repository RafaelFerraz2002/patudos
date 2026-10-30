import { type LatLng } from '@patudos/shared';
import { Platform, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import { MAP_HEIGHT } from '@/features/alerts/LocationPicker';
import { radius, spacing, useTheme } from '@/theme';
import { useMapStyle } from '@/features/map/map-style';

interface Props {
  point: LatLng;
  /** Map and marker names for screen readers. */
  mapLabel: string;
  markerLabel: string;
  /** Shown under the map (e.g. "Localização aproximada"). */
  note?: string;
}

const DELTA = 0.01;

/** Read-only map centred on one marker (found report location). */
export function StaticPointMap({ point, mapLabel, markerLabel, note }: Props) {
  const { colors } = useTheme();
  const mapStyle = useMapStyle();
  const coordinate = { latitude: point.lat, longitude: point.lng };
  return (
    <View style={styles.container}>
      <View style={[styles.mapWrap, { borderColor: colors.border }]}>
        <MapView
          style={StyleSheet.absoluteFill}
          provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : undefined}
          customMapStyle={mapStyle}
          region={{ ...coordinate, latitudeDelta: DELTA, longitudeDelta: DELTA }}
          accessibilityLabel={mapLabel}
          toolbarEnabled={false}
          scrollEnabled={false}
          rotateEnabled={false}
          pitchEnabled={false}
        >
          <Marker
            coordinate={coordinate}
            pinColor={colors.primary}
            title={markerLabel}
            accessibilityLabel={markerLabel}
          />
        </MapView>
      </View>
      {note ? <Text style={[styles.note, { color: colors.muted }]}>{note}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.xs },
  mapWrap: { height: MAP_HEIGHT, borderRadius: radius.md, borderWidth: 1, overflow: 'hidden' },
  note: { fontSize: 13 },
});
