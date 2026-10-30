'use client';

import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { Circle, MapContainer, Marker, TileLayer, Tooltip } from 'react-leaflet';
import { SIGHTING_COLOR, sightingFillOpacities, sightingOutlineOpacity } from '@/lib/map-style';
import { markerIconDefault, OSM_ATTRIBUTION, OSM_TILES } from './leaflet-icon';

export interface MapPoint {
  lat: number;
  lng: number;
}

export interface AlertMapProps {
  lastSeen: MapPoint;
  lastSeenLabel: string;
  /** Approximate sighting points with a ready-made tooltip text; older ones are drawn fainter. */
  sightings: (MapPoint & { id: string; label: string; seenAt: string })[];
  mapLabel: string;
}

/** Radius drawn around approximate sightings (the API fuzzes them by ~100–300 m). */
const SIGHTING_RADIUS_M = 300;

export default function AlertMapClient({
  lastSeen,
  lastSeenLabel,
  sightings,
  mapLabel,
}: AlertMapProps) {
  const fills = sightingFillOpacities(sightings);
  const points = [lastSeen, ...sightings].map((p) => L.latLng(p.lat, p.lng));
  // One point: centre on it; several: fit them all, with room for the 300 m circles.
  const view =
    points.length === 1
      ? { center: points[0], zoom: 15 }
      : { bounds: L.latLngBounds(points).pad(0.15) };

  return (
    <div className="map" role="region" aria-label={mapLabel}>
      <MapContainer {...view} scrollWheelZoom={false} style={{ height: '100%', width: '100%' }}>
        <TileLayer url={OSM_TILES} attribution={OSM_ATTRIBUTION} />
        <Marker
          position={[lastSeen.lat, lastSeen.lng]}
          icon={markerIconDefault}
          alt={lastSeenLabel}
          title={lastSeenLabel}
        >
          <Tooltip>{lastSeenLabel}</Tooltip>
        </Marker>
        {sightings.map((s, i) => (
          <Circle
            key={s.id}
            center={[s.lat, s.lng]}
            radius={SIGHTING_RADIUS_M}
            // Light fill so overlapping circles keep the streets readable; the fill fades with age
            // and the outline only a little, so older sightings stay visible (3:1 on the map).
            pathOptions={{
              color: SIGHTING_COLOR,
              fillColor: SIGHTING_COLOR,
              fillOpacity: fills[i],
              opacity: sightingOutlineOpacity(fills[i]!),
              weight: 2,
            }}
          >
            <Tooltip>{s.label}</Tooltip>
          </Circle>
        ))}
      </MapContainer>
    </div>
  );
}
