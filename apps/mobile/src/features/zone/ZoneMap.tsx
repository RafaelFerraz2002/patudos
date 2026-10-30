import { type LatLng } from '@patudos/shared';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, View } from 'react-native';
import MapView, {
  Circle,
  type MapPressEvent,
  Marker,
  type MarkerDragStartEndEvent,
  PROVIDER_GOOGLE,
} from 'react-native-maps';
import { radius, useTheme } from '@/theme';
import { useMapStyle } from '@/features/map/map-style';

const MAP_HEIGHT = 280;
const METRES_PER_DEG = 111_320;

interface Props {
  centre: LatLng;
  radiusM: number;
  onChange: (centre: LatLng) => void;
}

/** Span that fits the whole circle with a margin. */
const deltaFor = (radiusM: number) => (radiusM * 2.6) / METRES_PER_DEG;
const toMap = (p: LatLng) => ({ latitude: p.lat, longitude: p.lng });

/** Map with the zone circle around a draggable centre; tapping the map moves the centre. */
export function ZoneMap({ centre, radiusM, onChange }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const mapStyle = useMapStyle();
  const mapRef = useRef<MapView>(null);
  // Moves made on the map must not re-centre it; the others (GPS, saved point, radius) must.
  const internal = useRef<LatLng | null>(null);

  useEffect(() => {
    if (internal.current === centre) return;
    const delta = deltaFor(radiusM);
    mapRef.current?.animateToRegion(
      { ...toMap(centre), latitudeDelta: delta, longitudeDelta: delta },
      300,
    );
  }, [centre, radiusM]);

  const move = (coordinate: { latitude: number; longitude: number }) => {
    const next = { lat: coordinate.latitude, lng: coordinate.longitude };
    internal.current = next;
    onChange(next);
  };

  const delta = deltaFor(radiusM);
  return (
    <View style={[styles.wrap, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : undefined}
        customMapStyle={mapStyle}
        initialRegion={{ ...toMap(centre), latitudeDelta: delta, longitudeDelta: delta }}
        onPress={(e: MapPressEvent) => move(e.nativeEvent.coordinate)}
        accessibilityLabel={t('zone.mapLabel')}
        toolbarEnabled={false}
      >
        <Circle
          center={toMap(centre)}
          radius={radiusM}
          strokeColor={colors.primary}
          strokeWidth={2}
          fillColor={`${colors.primary}33`}
        />
        <Marker
          coordinate={toMap(centre)}
          draggable
          onDragEnd={(e: MarkerDragStartEndEvent) => move(e.nativeEvent.coordinate)}
          pinColor={colors.primary}
          accessibilityLabel={t('zone.markerLabel')}
        />
      </MapView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { height: MAP_HEIGHT, borderRadius: radius.md, borderWidth: 1, overflow: 'hidden' },
});
