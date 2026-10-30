import { OSM_DAYS, type OpeningHoursLabels } from '@patudos/shared';

type Translate = (key: string) => string;

/** "1,2" for `places.guidance.distance` ("{{km}} km"); the API already rounds to one decimal. */
export function formatKm(km: number, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(km);
}

/** `places.hours.*` for the shared hours formatter (`placeHours` in `@patudos/shared`). */
export function hoursLabels(t: Translate): OpeningHoursLabels {
  const days = Object.fromEntries(
    OSM_DAYS.map((day) => [day, t(`places.hours.days.${day}`)]),
  ) as OpeningHoursLabels['days'];
  return {
    days,
    open24h: t('places.hours.open24h'),
    allDay: t('places.hours.allDay'),
    closed: t('places.hours.closed'),
  };
}
