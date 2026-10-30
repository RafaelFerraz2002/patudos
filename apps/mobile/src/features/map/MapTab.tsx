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
import { initialMapRegion, zoneRegion } from './initial-region';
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
/** At most this long without a map while the alert zone loads (slow API, captive Wi-Fi). */
export const ZONE_WAIT_MS = 1500;

function nearbyRegion(point: LatLng): MapRegion {
  return {
    latitude: point.lat,
    longitude: point.lng,
    latitudeDelta: NEARBY_DELTA,
    longitudeDelta: NEARBY_DELTA,
  };
}

/** Map tab: alerts, found animals and sightings in view, clustered, with filters. */
export function MapTab() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const mapStyle = useMapStyle();
  const { width } = useWindowDimensions();
  const mapRef = useRef<MapView>(null);

  // Location: silently on mount (only when already allowed), explained first on "locate me".
  const location = useApproxLocation();
  const { request, coords, status } = location;

  // Where to open: the GPS fix if it is already known, else the alert zone, else the last region
  // viewed, else the whole country. The map waits for the phone's prefs (quick) and, for at most
  // ZONE_WAIT_MS, for the zone query; a paused (offline) or slow query does not hold it back, and
  // a zone that arrives later recentres the map if the user has not touched it yet.
  const signedIn = useSession((s) => s.status === 'signedIn');
  const zone = useZone();
  const prefsHydrated = useMapPrefs((s) => s.hydrated);
  const lastRegion = useMapPrefs((s) => s.lastRegion);
  const [zoneWaitOver, setZoneWaitOver] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setZoneWaitOver(true), ZONE_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);
  const zoneSettled =
    !signedIn || !zone.isPending || zone.fetchStatus !== 'fetching' || zoneWaitOver;
  const ready = prefsHydrated && (zoneSettled || coords !== null);
  const [initial, setInitial] = useState<MapRegion | null>(null);
  if (ready && initial === null) {
    setInitial(
      coords
        ? nearbyRegion(coords)
        : (initialMapRegion({ zone: zone.data?.zone ?? null, lastRegion }) ?? PORTUGAL_REGION),
    );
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

  const [askLocation, setAskLocation] = useState(false);
  const centreOnFix = useRef(true);
  /** The user dragged or pinched the map: a late zone no longer moves it. */
  const touched = useRef(false);

  useEffect(() => {
    void request({ silent: true });
  }, [request]);

  // Centre on a fix only once the map is mounted: a fix that arrives earlier is kept until then
  // (or already chose `initial`), never consumed against a missing map.
  useEffect(() => {
    if (!coords || !centreOnFix.current || !initial) return;
    centreOnFix.current = false;
    setAskLocation(false);
    animateTo(coords, NEARBY_DELTA);
  }, [coords, initial, animateTo]);

  // The zone arrived after the map opened without it (slow or offline query).
  const lateZone = zone.data?.zone ?? null;
  const zoneHandled = useRef(false);
  useEffect(() => {
    if (!initial || zoneHandled.current || zone.isPending) return;
    zoneHandled.current = true;
    if (!lateZone || coords || touched.current) return;
    const target = zoneRegion(lateZone);
    if (target.latitude === initial.latitude && target.longitude === initial.longitude) return;
    animateTo(lateZone.location, target.latitudeDelta);
  }, [initial, lateZone, zone.isPending, coords, animateTo]);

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
          onTouchStart={() => {
            touched.current = true;
          }}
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
