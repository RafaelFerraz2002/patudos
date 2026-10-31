'use client';

import {
  hasOsmPlaces,
  OSM_COPYRIGHT_URL,
  PLACES_GUIDANCE_RADIUS_KM,
  type NearbyPlace,
  type NearbyPlacePage,
} from '@patudos/shared';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { copy } from '@/lib/copy';
import { t } from '@/lib/i18n';
import {
  directionsHref,
  formatDistanceKm,
  formatPhone,
  placeHours,
  placeKindLabel,
  telHref,
} from '@/lib/place-format';
import { requestNearbyPlaces } from '@/lib/places-client';
import type { MapPoint } from './AlertMapClient';
import { VerifiedBadge } from './VerifiedBadge';

/**
 * What the distances are measured from, said in the list title: the alert's public last-seen
 * point, the place the finder sent in the form, or the visitor after "Ver veterinários perto
 * de mim".
 */
export type GuidanceOrigin = 'lastSeen' | 'sent' | 'you';

const LIST_TITLE = {
  lastSeen: 'places.guidance.listTitleLastSeen',
  sent: 'places.guidance.listTitleSentPoint',
  you: 'places.guidance.listTitleNearYou',
} as const satisfies Record<GuidanceOrigin, string>;

type State =
  | { kind: 'idle' }
  | { kind: 'locating' }
  | { kind: 'loading' }
  | { kind: 'list'; page: NearbyPlacePage; origin: GuidanceOrigin }
  | { kind: 'locationError' }
  | { kind: 'error'; point: MapPoint | null; origin: GuidanceOrigin };

interface Props {
  /**
   * The list rendered on the server (alert page): `undefined` when nothing was looked up yet,
   * `null` when the lookup failed (the card offers "Tentar outra vez" around `point`).
   */
  initial?: NearbyPlacePage | null;
  /**
   * Where to look. With `initial`, the point that list was made for (not fetched again);
   * otherwise each new point loads the list (the collar page passes the point the finder sent).
   */
  point?: MapPoint | null;
  /** What `point` is (the list title says it); 'sent' by default. */
  origin?: Exclude<GuidanceOrigin, 'you'>;
  /** "Ver veterinários perto de mim": the list again, around the visitor (asked only on a tap). */
  showLocateButton?: boolean;
}

const pointKey = (p: MapPoint | null | undefined) => (p ? `${p.lat},${p.lng}` : null);

function initialState(
  initial: NearbyPlacePage | null | undefined,
  point: MapPoint | null | undefined,
  origin: GuidanceOrigin,
): State {
  if (initial === undefined) return { kind: 'idle' };
  return initial
    ? { kind: 'list', page: initial, origin }
    : { kind: 'error', point: point ?? null, origin };
}

/**
 * "Leva-o a um veterinário para ler o microchip": why, then the nearest verified organizations
 * and OpenStreetMap vets/shelters (nearest first) with the phone number, "Ligar" and
 * "Como chegar", under a title that says where the distances are from. The visitor's position is
 * asked for only on a tap, sent by POST, cut to ~110 m and stored nowhere (R11).
 */
export function FoundGuidance({
  initial,
  point,
  origin = 'sent',
  showLocateButton = false,
}: Props) {
  const [state, setState] = useState<State>(() => initialState(initial, point, origin));
  // The point the current list (or request) is for: a re-render with the same point is a no-op.
  const loadedFor = useRef<string | null>(initial !== undefined ? pointKey(point) : null);
  // Bumped by every lookup and locate: answers to an older one are dropped.
  const generation = useRef(0);

  async function load(at: MapPoint, from: GuidanceOrigin) {
    loadedFor.current = pointKey(at);
    const id = ++generation.current;
    setState({ kind: 'loading' });
    const page = await requestNearbyPlaces(at);
    if (id !== generation.current) return;
    setState(
      page ? { kind: 'list', page, origin: from } : { kind: 'error', point: at, origin: from },
    );
  }

  const onPoint = useEffectEvent((at: MapPoint) => {
    if (loadedFor.current !== pointKey(at)) void load(at, origin);
  });
  const key = pointKey(point);
  useEffect(() => {
    if (point) onPoint(point);
    // Keyed on the coordinates, not the object: a parent re-render with an equal point is a no-op.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  function locate() {
    const id = ++generation.current;
    if (!navigator.geolocation) {
      setState({ kind: 'locationError' });
      return;
    }
    setState({ kind: 'locating' });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (id === generation.current) {
          void load({ lat: pos.coords.latitude, lng: pos.coords.longitude }, 'you');
        }
      },
      () => {
        if (id === generation.current) setState({ kind: 'locationError' });
      },
      // Cut to ~110 m anyway: a coarse, recent fix is enough and quicker.
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 300_000 },
    );
  }

  function retry(at: MapPoint | null, from: GuidanceOrigin) {
    if (at) void load(at, from);
    else locate();
  }

  const busy = state.kind === 'locating' || state.kind === 'loading';

  return (
    <div className="card guidance">
      <h3 className="guidance__title">{t('places.guidance.title')}</h3>
      <p className="guidance__why">{t('places.guidance.why')}</p>
      {showLocateButton ? (
        <button
          type="button"
          className="button button--secondary guidance__locate"
          onClick={locate}
          disabled={busy}
        >
          {t('places.guidance.findNearMe')}
        </button>
      ) : null}
      <div className="guidance__body" aria-live="polite" aria-busy={busy}>
        <GuidanceBody state={state} onRetry={retry} />
      </div>
    </div>
  );
}

function GuidanceBody({
  state,
  onRetry,
}: {
  state: State;
  onRetry: (point: MapPoint | null, origin: GuidanceOrigin) => void;
}) {
  switch (state.kind) {
    case 'idle':
      return null;
    case 'locating':
      return <p className="hint">{t('places.guidance.locating')}</p>;
    case 'loading':
      return <p className="hint">{t('places.guidance.loading')}</p>;
    case 'locationError':
      return <p className="notice notice--error">{t('places.guidance.locationDenied')}</p>;
    case 'error':
      return (
        <>
          <p className="notice notice--error">{t('places.guidance.error')}</p>
          <button
            type="button"
            className="button button--secondary"
            onClick={() => onRetry(state.point, state.origin)}
          >
            {t('places.guidance.retry')}
          </button>
        </>
      );
    case 'list':
      return <PlaceList places={state.page.items} origin={state.origin} />;
  }
}

function PlaceList({ places, origin }: { places: NearbyPlace[]; origin: GuidanceOrigin }) {
  if (places.length === 0) {
    return <p className="hint">{t('places.guidance.empty', { km: PLACES_GUIDANCE_RADIUS_KM })}</p>;
  }
  return (
    <>
      <h4 className="guidance__list-title">{t(LIST_TITLE[origin])}</h4>
      {/* OSM hours are often out of date, and not every place reads chips. */}
      <p className="hint">{t('places.guidance.callFirst')}</p>
      {/* An ordered list (nearest first); role="list" keeps the semantics with list-style: none. */}
      <ol className="places" role="list">
        {places.map((place) => (
          <PlaceItem key={`${place.source}:${place.id}`} place={place} />
        ))}
      </ol>
      {hasOsmPlaces(places) ? (
        <p className="guidance__attribution">
          <a href={OSM_COPYRIGHT_URL} target="_blank" rel="noopener noreferrer">
            {t('places.attribution')}
            <span className="visually-hidden"> {copy.share.newWindow}</span>
          </a>
        </p>
      ) : null}
    </>
  );
}

function PlaceItem({ place }: { place: NearbyPlace }) {
  const hours = placeHours(place);
  return (
    <li className="place">
      <p className="place__name">
        {place.org ? (
          <>
            <a href={`/o/${encodeURIComponent(place.org.publicSlug)}`}>{place.name}</a>
            <VerifiedBadge />
          </>
        ) : (
          <span>{place.name}</span>
        )}
      </p>
      <p className="place__meta">
        {placeKindLabel(place)} · {formatDistanceKm(place.distanceKm)}
      </p>
      {place.addressText ? <p className="place__detail">{place.addressText}</p> : null}
      {hours ? <p className="place__detail">{hours}</p> : null}
      {/* The number itself, not only a tel: link: on a desktop a link does nothing. */}
      {place.phone ? <p className="place__detail">{formatPhone(place.phone)}</p> : null}
      <div className="place__actions">
        {place.phone ? (
          <a
            className="button button--secondary"
            href={telHref(place.phone)}
            aria-label={t('places.guidance.callA11y', { name: place.name })}
          >
            {t('places.guidance.call')}
          </a>
        ) : null}
        <a
          className="button button--secondary"
          href={directionsHref(place.location)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${t('places.guidance.directionsA11y', { name: place.name })} ${copy.share.newWindow}`}
        >
          {t('places.guidance.directions')}
        </a>
      </div>
    </li>
  );
}
