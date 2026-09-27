'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { copy } from '@/lib/copy';
import { interpolate, t } from '@/lib/i18n';
import type { MapPoint } from './AlertMapClient';

const PickerMap = dynamic(() => import('./PickerMap'), {
  ssr: false,
  loading: () => (
    <div className="map map--picker map--loading" aria-busy="true">
      {copy.alert.mapLoading}
    </div>
  ),
});

/** Mainland Portugal, whole-country zoom: where the picker opens when there is no better point. */
const PORTUGAL_CENTER: MapPoint = { lat: 39.6, lng: -8.0 };
const PORTUGAL_ZOOM = 7;
const PIN_ZOOM = 15;

interface Props {
  id: string;
  legend: string;
  /**
   * Where the map opens (e.g. the alert's last-seen point). Without it (collar QR page) no map
   * is loaded until the visitor asks for one ("Escolher no mapa") or shares their location.
   */
  initialCenter?: MapPoint;
  value: MapPoint | null;
  onChange: (point: MapPoint) => void;
  error?: string;
  /** Who sees the point (default: the alert forms' "owner exact, others approximate"). */
  privacyHint?: string;
}

/** Click-to-pin map plus "Usar a minha localização", as a labelled fieldset. */
export function LocationPicker({
  id,
  legend,
  initialCenter,
  value,
  onChange,
  error,
  privacyHint = copy.form.locationPrivacy,
}: Props) {
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState(false);
  const [mapRequested, setMapRequested] = useState(false);
  const showMap = initialCenter !== undefined || mapRequested || value !== null;

  function locateMe() {
    if (!('geolocation' in navigator)) {
      setGeoError(true);
      return;
    }
    setLocating(true);
    setGeoError(false);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        onChange({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      },
      () => {
        setLocating(false);
        setGeoError(true);
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    );
  }

  const status = locating
    ? copy.form.locating
    : geoError
      ? copy.form.locationUnavailable
      : value
        ? interpolate(copy.form.pinSet, { lat: value.lat.toFixed(5), lng: value.lng.toFixed(5) })
        : showMap
          ? copy.form.pickerHint
          : '';

  return (
    <fieldset
      className="field"
      id={id}
      tabIndex={-1}
      aria-describedby={error ? `${id}-status ${id}-error` : `${id}-status`}
    >
      <legend>{legend}</legend>
      <p className="hint">{privacyHint}</p>
      {showMap && (
        <PickerMap
          initialCenter={initialCenter ?? value ?? PORTUGAL_CENTER}
          initialZoom={initialCenter ? undefined : value ? PIN_ZOOM : PORTUGAL_ZOOM}
          value={value}
          onChange={onChange}
          label={copy.form.pickerLabel}
          pinLabel={t('alerts.form.pinLabel')}
        />
      )}
      <div className="picker-actions">
        <button
          type="button"
          className="button button--secondary"
          onClick={locateMe}
          disabled={locating}
        >
          {t('common.useMyLocation')}
        </button>
        {!showMap && (
          <button
            type="button"
            className="button button--secondary"
            onClick={() => setMapRequested(true)}
          >
            {copy.form.pickOnMap}
          </button>
        )}
      </div>
      <p id={`${id}-status`} className="hint" aria-live="polite">
        {status}
      </p>
      {error && (
        <p id={`${id}-error`} className="field__error">
          {error}
        </p>
      )}
    </fieldset>
  );
}
