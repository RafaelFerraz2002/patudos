'use client';

import 'leaflet/dist/leaflet.css';
import { useEffect } from 'react';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import { markerIconDefault, OSM_ATTRIBUTION, OSM_TILES } from './leaflet-icon';
import type { MapPoint } from './AlertMapClient';

export interface PickerMapProps {
  /** Where the map opens (the alert's last-seen point). */
  initialCenter: MapPoint;
  /** Zoom it opens at (default 14, street level). */
  initialZoom?: number;
  value: MapPoint | null;
  onChange: (point: MapPoint) => void;
  label: string;
  pinLabel: string;
}

function ClickToPick({ onChange }: { onChange: (point: MapPoint) => void }) {
  useMapEvents({
    click: (e) => onChange({ lat: e.latlng.lat, lng: e.latlng.lng }),
  });
  return null;
}

/** Follows the pin when it is set from outside the map (browser geolocation). */
function FollowPin({ value }: { value: MapPoint | null }) {
  const map = useMap();
  useEffect(() => {
    if (value && !map.getBounds().contains([value.lat, value.lng])) {
      map.setView([value.lat, value.lng], Math.max(map.getZoom(), 15));
    }
  }, [map, value]);
  return null;
}

export default function PickerMap({
  initialCenter,
  initialZoom = 14,
  value,
  onChange,
  label,
  pinLabel,
}: PickerMapProps) {
  return (
    <div className="map map--picker" role="region" aria-label={label}>
      <MapContainer
        center={[initialCenter.lat, initialCenter.lng]}
        zoom={initialZoom}
        scrollWheelZoom={false}
        style={{ height: '100%', width: '100%' }}
      >
        <TileLayer url={OSM_TILES} attribution={OSM_ATTRIBUTION} />
        <ClickToPick onChange={onChange} />
        <FollowPin value={value} />
        {value && (
          <Marker
            position={[value.lat, value.lng]}
            icon={markerIconDefault}
            alt={pinLabel}
            title={pinLabel}
          />
        )}
      </MapContainer>
    </div>
  );
}
