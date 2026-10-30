import { type LatLng } from '@patudos/shared';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, Text, View } from 'react-native';
import MapView, {
  type MapPressEvent,
  Marker,
  type MarkerDragStartEndEvent,
  PROVIDER_GOOGLE,
} from 'react-native-maps';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { radius, spacing, useTheme } from '@/theme';
import { useMapStyle } from '@/features/map/map-style';

export const MAP_HEIGHT = 220;
/** Where the map opens when nothing better is known. */
export const FALLBACK_CENTER: LatLng = { lat: 41.1579, lng: -8.6291 };
const DELTA = 0.05;
const PIN_DELTA = 0.01;

interface Props {
  value: LatLng | null;
  onChange: (value: LatLng) => void;
  /** Centre used while there is no value yet. */
  initialRegion?: LatLng;
  hint: string;
  /** Public-location warning, shown as an info notice. */
  warning?: string;
  /** Already-translated validation message. */
  error?: string;
  useMyLocationLabel: string;
  onUseMyLocation?: () => void;
  locating?: boolean;
  disabled?: boolean;
}

const toMap = (p: LatLng) => ({ latitude: p.lat, longitude: p.lng });

/**
 * Map with one draggable pin: drag it or tap the map to move it. "Usar a minha localização"
 * sits above it (the parent owns the permission flow, including the explanation card).
 */
export function LocationPicker({
  value,
  onChange,
  initialRegion,
  hint,
  warning,
  error,
  useMyLocationLabel,
  onUseMyLocation,
  locating,
  disabled,
}: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const mapStyle = useMapStyle();
  const mapRef = useRef<MapView>(null);
  // Changes made on the map itself must not re-centre it; external ones (GPS) must.
  const internal = useRef<LatLng | null>(null);

  const start = value ?? initialRegion ?? FALLBACK_CENTER;
  const delta = value ? PIN_DELTA : DELTA;

  useEffect(() => {
    const target = value ?? initialRegion;
    if (!target || internal.current === value) return;
    mapRef.current?.animateToRegion(
      { ...toMap(target), latitudeDelta: PIN_DELTA, longitudeDelta: PIN_DELTA },
      300,
    );
  }, [value, initialRegion]);

  const set = (coordinate: { latitude: number; longitude: number }) => {
    if (disabled) return;
    const next = { lat: coordinate.latitude, lng: coordinate.longitude };
    internal.current = next;
    onChange(next);
  };

  return (
    <View style={styles.container}>
      {onUseMyLocation ? (
        <Button
          testID="location-use-mine"
          label={useMyLocationLabel}
          variant="secondary"
          onPress={onUseMyLocation}
          loading={locating}
          disabled={disabled}
        />
      ) : null}
      <View
        style={[
          styles.mapWrap,
          { borderColor: error ? colors.danger : colors.border, backgroundColor: colors.surface },
        ]}
      >
        <MapView
          ref={mapRef}
          style={StyleSheet.absoluteFill}
          provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : undefined}
          customMapStyle={mapStyle}
          initialRegion={{ ...toMap(start), latitudeDelta: delta, longitudeDelta: delta }}
          onPress={(e: MapPressEvent) => set(e.nativeEvent.coordinate)}
          accessibilityLabel={t('alerts.form.mapLabel')}
          toolbarEnabled={false}
        >
          {value ? (
            <Marker
              coordinate={toMap(value)}
              draggable={!disabled}
              onDragEnd={(e: MarkerDragStartEndEvent) => set(e.nativeEvent.coordinate)}
              pinColor={colors.primary}
              accessibilityLabel={t('alerts.form.pinLabel')}
            />
          ) : null}
        </MapView>
      </View>
      {error ? (
        <Text accessibilityLiveRegion="polite" style={[styles.hint, { color: colors.danger }]}>
          {error}
        </Text>
      ) : (
        <Text style={[styles.hint, { color: colors.muted }]}>{hint}</Text>
      )}
      {warning ? <Notice kind="info" text={warning} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.sm },
  mapWrap: {
    height: MAP_HEIGHT,
    borderRadius: radius.md,
    borderWidth: 1,
    overflow: 'hidden',
  },
  hint: { fontSize: 13, lineHeight: 18 },
});
