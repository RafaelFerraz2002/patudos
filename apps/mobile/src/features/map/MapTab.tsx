import { type LatLng, type MapItem } from '@patudos/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import MapView, { type MapPressEvent, PROVIDER_GOOGLE } from 'react-native-maps';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Notice } from '@/components/ui/Notice';
import { useSession } from '@/auth/session-store';
import { LocationCard } from '@/features/feed/LocationCard';
import { useApproxLocation } from '@/features/feed/use-location';
import { useZone } from '@/features/zone/queries';
import { radius, spacing, useTheme } from '@/theme';
import {
  type MapRegion,
  regionSpanTooLarge,
  regionToBbox,
  regionToBounds,
  regionToZoom,
  zoomToDelta,
} from './bbox';
import { ClusterMarker } from './ClusterMarker';
import { buildIndex, clustersFor } from './clusters';
import { MapFilters } from './MapFilters';
import { MapItemCard } from './MapItemCard';
import { MapMarker } from './MapMarker';
import { useMapStore } from './map-store';
import { useDebouncedRegion, useMapItems } from './queries';
import { useMapStyle } from './map-style';
import { initialMapRegion } from './initial-region';
import { useMapPrefs } from './map-prefs';

/** Mainland Portugal, zoomed out: where the map opens when the position is unknown. */
export const PORTUGAL_REGION: MapRegion = {
  latitude: 39.5,
  longitude: -8.0,
  latitudeDelta: 6,
  longitudeDelta: 6,
};
/** ~10 km across: the view around the user's position. */
const NEARBY_DELTA = 0.1;

/** Map tab: alerts, found animals and sightings in view, clustered, with filters. */
export function MapTab() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const mapStyle = useMapStyle();
  const { width } = useWindowDimensions();
  const mapRef = useRef<MapView>(null);

  // Where to open: the alert zone, else the last region viewed, else the whole country. The map
  // mounts once that is known (the zone query and the phone's prefs are both quick).
  const signedIn = useSession((s) => s.status === 'signedIn');
  const zone = useZone();
  const prefsHydrated = useMapPrefs((s) => s.hydrated);
  const lastRegion = useMapPrefs((s) => s.lastRegion);
  const ready = prefsHydrated && (!signedIn || !zone.isPending);
  const [initial, setInitial] = useState<MapRegion | null>(null);
  if (ready && initial === null) {
    setInitial(initialMapRegion({ zone: zone.data?.zone ?? null, lastRegion }) ?? PORTUGAL_REGION);
  }
  const [moved, setMoved] = useState<MapRegion | null>(null);
  const region = moved ?? initial ?? PORTUGAL_REGION;
  const setRegion = setMoved;
  const [selected, setSelected] = useState<MapItem | null>(null);
  const types = useMapStore((s) => s.types);
  const species = useMapStore((s) => s.species);

  const debounced = useDebouncedRegion(region);
  const tooLarge = regionSpanTooLarge(debounced);
  // Remember where the user looked (only regions the API can load), for the next time.
  const rememberRegion = useMapPrefs((s) => s.setLastRegion);
  useEffect(() => {
    if (moved && debounced === moved && !tooLarge) rememberRegion(debounced);
  }, [moved, debounced, tooLarge, rememberRegion]);
  const query = useMapItems({ bbox: tooLarge ? null : regionToBbox(debounced), species, types });
  const items = query.data?.items;

  const index = useMemo(() => buildIndex(items ?? []), [items]);
  const clusters = useMemo(
    () => clustersFor(index, regionToBounds(region), regionToZoom(region, width)),
    [index, region, width],
  );

  const animateTo = useCallback((point: LatLng, delta: number) => {
    mapRef.current?.animateToRegion(
      { latitude: point.lat, longitude: point.lng, latitudeDelta: delta, longitudeDelta: delta },
      400,
    );
  }, []);

  // Location: silently on mount (only when already allowed), explained first on "locate me".
  const location = useApproxLocation();
  const { request, coords, status } = location;
  const [askLocation, setAskLocation] = useState(false);
  const centreOnFix = useRef(true);

  useEffect(() => {
    void request({ silent: true });
  }, [request]);

  useEffect(() => {
    if (!coords || !centreOnFix.current) return;
    centreOnFix.current = false;
    setAskLocation(false);
    animateTo(coords, NEARBY_DELTA);
  }, [coords, animateTo]);

  const locateMe = () => {
    centreOnFix.current = true;
    if (status === 'granted') void request();
    else setAskLocation(true);
  };

  const onMapPress = (e: MapPressEvent) => {
    // Android also reports marker taps to the map.
    if (e.nativeEvent.action === 'marker-press') return;
    setSelected(null);
  };

  const showLocationCard = askLocation && status !== 'granted';
  const empty = !tooLarge && query.isSuccess && !query.isPlaceholderData && items?.length === 0;

  let bottom = null;
  if (showLocationCard) {
    bottom = (
      <LocationCard
        location={location}
        title={t('map.locationTitle')}
        idleBody={t('map.locationBody')}
        onDismiss={() => setAskLocation(false)}
      />
    );
  } else if (selected) {
    bottom = <MapItemCard item={selected} onClose={() => setSelected(null)} />;
  } else if (!tooLarge && query.isError) {
    bottom = (
      <View style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Notice kind="error" text={t('map.loadError')} />
        <Button
          label={t('common.retry')}
          variant="secondary"
          onPress={() => void query.refetch()}
        />
      </View>
    );
  } else if (empty) {
    bottom = (
      <View style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.panelTitle, { color: colors.text }]}>{t('map.emptyTitle')}</Text>
        <Text style={[styles.panelBody, { color: colors.muted }]}>{t('map.emptyBody')}</Text>
      </View>
    );
  }

  return (
    <View style={[styles.fill, { backgroundColor: colors.background }]}>
      {initial ? (
        <MapView
          ref={mapRef}
          style={StyleSheet.absoluteFill}
          provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : undefined}
          customMapStyle={mapStyle}
          initialRegion={initial}
          onRegionChangeComplete={setRegion}
          onPress={onMapPress}
          showsUserLocation={status === 'granted'}
          showsMyLocationButton={false}
          toolbarEnabled={false}
          accessibilityLabel={t('map.mapLabel')}
        >
          {clusters.map((c) =>
            c.kind === 'cluster' ? (
              <ClusterMarker
                key={`cluster-${c.id}-${c.count}`}
                lat={c.lat}
                lng={c.lng}
                count={c.count}
                onPress={() =>
                  animateTo({ lat: c.lat, lng: c.lng }, zoomToDelta(c.expansionZoom, width))
                }
              />
            ) : (
              <MapMarker
                key={`${c.item.type}-${c.item.id}-${selected?.id === c.item.id ? 'on' : 'off'}`}
                item={c.item}
                selected={selected?.id === c.item.id}
                onPress={setSelected}
              />
            ),
          )}
        </MapView>
      ) : null}

      <View style={styles.top} pointerEvents="box-none">
        <MapFilters />
        <View style={styles.notices} pointerEvents="box-none">
          {tooLarge ? <Notice kind="info" text={t('map.zoomIn')} /> : null}
          {!tooLarge && query.data?.truncated ? (
            <Notice kind="info" text={t('map.truncated')} />
          ) : null}
        </View>
      </View>

      <View style={styles.bottom} pointerEvents="box-none">
        <View style={styles.controls} pointerEvents="box-none">
          {query.isFetching ? (
            <ActivityIndicator color={colors.primary} accessibilityLabel={t('common.loading')} />
          ) : null}
          <IconButton
            icon="navigate-outline"
            accessibilityLabel={t('map.locate')}
            onPress={locateMe}
            color={colors.primary}
            style={{
              ...styles.locate,
              backgroundColor: colors.surface,
              borderColor: colors.border,
            }}
          />
        </View>
        {bottom}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  top: { position: 'absolute', top: 0, left: 0, right: 0 },
  notices: { paddingHorizontal: spacing.md, paddingTop: spacing.sm, gap: spacing.sm },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  controls: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  locate: { borderRadius: radius.lg, borderWidth: 1 },
  panel: {
    margin: spacing.md,
    padding: spacing.md,
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.lg,
  },
  panelTitle: { fontSize: 17, fontWeight: '700' },
  panelBody: { fontSize: 15, lineHeight: 21 },
});
