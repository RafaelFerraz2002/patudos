import { Ionicons } from '@expo/vector-icons';
import { type LatLng, type Sighting } from '@patudos/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { formatRelativeTime } from '@/features/posts/time';
import { radius, spacing, useTheme } from '@/theme';
import { MAP_HEIGHT } from './LocationPicker';
import { useMapStyle } from '@/features/map/map-style';

interface Props {
  lastSeen: LatLng;
  lastSeenAt: string;
  /** Oldest first (`order=seenAt`); those without a location are skipped. */
  sightings: Sighting[];
  /** Non-owners get fuzzed sighting positions; say so under the map. */
  showApproximateNote: boolean;
}

const toMap = (p: LatLng) => ({ latitude: p.lat, longitude: p.lng });
const EDGE = { top: 48, right: 48, bottom: 48, left: 48 };
const MARKER = 28;

/**
 * Sightings drawn on the trail: those sent without a location carry the last-seen point as a
 * placeholder and would end the trail where the animal is not.
 */
export function locatedSightings(sightings: Sighting[]): Sighting[] {
  return sightings.filter((s) => s.locationProvided);
}

/**
 * Trail numbers (oldest = 1) of `sightings` (oldest first): only located "Vi-o" sightings. A
 * located "Está comigo" is drawn with its own hand marker and its row shows the hand, so the
 * numbers on the map and in the list always match.
 */
export function trailSteps(sightings: readonly Sighting[]): Map<string, number> {
  const steps = new Map<string, number>();
  for (const s of sightings) {
    if (s.locationProvided && s.kind !== 'HAVE_IT') steps.set(s.id, steps.size + 1);
  }
  return steps;
}

/** Points of the trail in time order: the last-seen spot and every located sighting. */
export function trailPoints(lastSeen: LatLng, lastSeenAt: string, sightings: Sighting[]) {
  return [
    { at: lastSeenAt, location: lastSeen },
    ...locatedSightings(sightings).map((s) => ({ at: s.seenAt, location: s.location })),
  ].sort((a, b) => a.at.localeCompare(b.at));
}

/**
 * Whether the map should (re-)fit the trail: once it is ready and the trail has more points
 * than when it last fitted (first load of the sightings, or a sighting added later).
 * `fittedLength` is 0 before the first fit.
 */
export function shouldFit(ready: boolean, fittedLength: number, pathLength: number): boolean {
  return ready && pathLength > 1 && pathLength > fittedLength;
}

/** Last-seen pin + numbered sighting markers joined by a line in `seenAt` order. */
export function TrailMap({
  lastSeen,
  lastSeenAt,
  sightings: allSightings,
  showApproximateNote,
}: Props) {
  const { t, i18n } = useTranslation();
  const sightings = useMemo(() => locatedSightings(allSightings), [allSightings]);
  const steps = useMemo(() => trailSteps(allSightings), [allSightings]);
  const { colors } = useTheme();
  const mapStyle = useMapStyle();
  const mapRef = useRef<MapView>(null);
  const now = new Date();
  const path = useMemo(
    () => trailPoints(lastSeen, lastSeenAt, sightings).map((p) => toMap(p.location)),
    [lastSeen, lastSeenAt, sightings],
  );
  const [ready, setReady] = useState(false);
  // Refreshes that do not add points never re-fit, so they don't fight the user's panning.
  const fittedLength = useRef(0);

  useEffect(() => {
    if (!shouldFit(ready, fittedLength.current, path.length)) return;
    fittedLength.current = path.length;
    mapRef.current?.fitToCoordinates(path, { edgePadding: EDGE, animated: true });
  }, [ready, path]);

  return (
    <View style={styles.container}>
      <View style={[styles.mapWrap, { borderColor: colors.border }]}>
        <MapView
          ref={mapRef}
          style={StyleSheet.absoluteFill}
          provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : undefined}
          customMapStyle={mapStyle}
          initialRegion={{ ...toMap(lastSeen), latitudeDelta: 0.03, longitudeDelta: 0.03 }}
          onMapReady={() => setReady(true)}
          accessibilityLabel={t('alerts.detail.trail')}
          toolbarEnabled={false}
        >
          {path.length > 1 ? (
            <Polyline coordinates={path} strokeColor={colors.primary} strokeWidth={3} />
          ) : null}
          <Marker
            coordinate={toMap(lastSeen)}
            pinColor={colors.primary}
            title={t('alerts.detail.lastSeenMarker')}
            description={formatRelativeTime(lastSeenAt, now, i18n.language, t)}
            accessibilityLabel={t('alerts.detail.lastSeenMarker')}
          />
          {sightings.map((s) => {
            const when = formatRelativeTime(s.seenAt, now, i18n.language, t);
            const step = steps.get(s.id);
            if (step === undefined) {
              // "Está comigo": where the animal is now, in the success colour, no number.
              const label = t('alerts.detail.haveItMarker', { when });
              return (
                <Marker
                  key={s.id}
                  coordinate={toMap(s.location)}
                  title={label}
                  accessibilityLabel={label}
                  anchor={{ x: 0.5, y: 0.5 }}
                >
                  <View
                    style={[
                      styles.step,
                      { backgroundColor: colors.surface, borderColor: colors.success },
                    ]}
                  >
                    <Ionicons
                      name="hand-left"
                      size={16}
                      color={colors.success}
                      accessibilityElementsHidden
                    />
                  </View>
                </Marker>
              );
            }
            return (
              <Marker
                key={s.id}
                coordinate={toMap(s.location)}
                title={t('alerts.detail.trailStep', { index: step, when })}
                accessibilityLabel={t('alerts.detail.sightingMarker', { index: step })}
                anchor={{ x: 0.5, y: 0.5 }}
              >
                <View
                  style={[
                    styles.step,
                    { backgroundColor: colors.surface, borderColor: colors.primary },
                  ]}
                >
                  <Text style={[styles.stepText, { color: colors.primary }]}>{step}</Text>
                </View>
              </Marker>
            );
          })}
        </MapView>
      </View>
      {showApproximateNote ? (
        <Text style={[styles.note, { color: colors.muted }]}>
          {t('alerts.detail.approximateLocation')}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.xs },
  mapWrap: { height: MAP_HEIGHT, borderRadius: radius.md, borderWidth: 1, overflow: 'hidden' },
  step: {
    width: MARKER,
    height: MARKER,
    borderRadius: MARKER / 2,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { fontSize: 13, fontWeight: '800' },
  note: { fontSize: 13 },
});
