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

interface Props {
  id: string;
  legend: string;
  initialCenter: MapPoint;
  value: MapPoint | null;
  onChange: (point: MapPoint) => void;
  error?: string;
}

/** Click-to-pin map plus "Usar a minha localização", as a labelled fieldset. */
export function LocationPicker({ id, legend, initialCenter, value, onChange, error }: Props) {
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState(false);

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
        : copy.form.pickerHint;

  return (
    <fieldset
      className="field"
      id={id}
      tabIndex={-1}
      aria-describedby={error ? `${id}-status ${id}-error` : `${id}-status`}
    >
      <legend>{legend}</legend>
      <p className="hint">{copy.form.locationPrivacy}</p>
      <PickerMap
        initialCenter={initialCenter}
        value={value}
        onChange={onChange}
        label={copy.form.pickerLabel}
        pinLabel={t('alerts.form.pinLabel')}
      />
      <button
        type="button"
        className="button button--secondary"
        onClick={locateMe}
        disabled={locating}
      >
        {t('common.common.useMyLocation')}
      </button>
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
