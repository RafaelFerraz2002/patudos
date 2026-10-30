import { isHttpUrl, type LatLng } from '@patudos/shared';
import { Linking } from 'react-native';

/**
 * "Como chegar": the phone's maps app with the organization as the destination — `geo:` on
 * Android (any maps app may answer, with the name as the pin label), Apple Maps on iOS.
 */
export function directionsUrl(point: LatLng, name: string, platform: string): string {
  const at = `${point.lat},${point.lng}`;
  return platform === 'ios'
    ? `maps://?daddr=${at}&q=${encodeURIComponent(name)}`
    : `geo:${at}?q=${at}(${encodeURIComponent(name)})`;
}

/** Web fallback when no maps app takes the link (the same one the web page uses). */
export function webDirectionsUrl(point: LatLng): string {
  return `https://www.openstreetmap.org/directions?to=${point.lat},${point.lng}`;
}

/** Only `http(s)` sites are opened (the API already refuses anything else). */
export function safeWebsite(raw: string | null): string | null {
  return raw && isHttpUrl(raw) ? raw : null;
}

export function mailtoUrl(email: string): string {
  return `mailto:${email}`;
}

/** Website without the scheme and trailing slash, for the button text. */
export function displayWebsite(url: string): string {
  return url.replace(/^https?:\/\//i, '').replace(/\/$/, '');
}

export async function openDirections(point: LatLng, name: string, platform: string) {
  try {
    await Linking.openURL(directionsUrl(point, name, platform));
  } catch {
    await Linking.openURL(webDirectionsUrl(point));
  }
}
