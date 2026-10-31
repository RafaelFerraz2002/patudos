import { Ionicons } from '@expo/vector-icons';
import {
  type Custody,
  hasOsmPlaces,
  type LatLng,
  type NearbyPlace,
  OSM_COPYRIGHT_URL,
  placeHours,
  PLACES_GUIDANCE_RADIUS_KM,
} from '@patudos/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Button } from '@/components/ui/Button';
import { ButtonRow } from '@/components/ui/ButtonRow';
import { VerifiedBadge } from '@/components/ui/VerifiedBadge';
import { openDirections } from '@/features/organizations/links';
import { openPhoneCall } from '@/lib/phone';
import { useIsOnline } from '@/offline/use-online';
import { MIN_TOUCH, radius, spacing, useTheme } from '@/theme';
import { formatKm, hoursLabels } from './format';
import { useNearbyPlaces } from './queries';

/** Rows shown before "Ver mais locais": the card sits above the report itself (DES-1). */
export const PLACES_SHOWN_FIRST = 3;

interface Props {
  /** A point the app already has (the report's exact place or the form's pin); never asked for. */
  point: LatLng;
  /** `SEEN_ON_STREET` gets the "if you can pick it up safely" variant of the why (R14). */
  custody: Custody;
}

/**
 * "Leva-o a um veterinário para ler o microchip": why, then the nearest verified organizations
 * and OpenStreetMap vets/shelters (nearest first) with "Ligar" and "Como chegar" — the first 3,
 * the rest behind "Ver mais locais". The title and why need no network; offline (NetInfo) the
 * list waits and loads when the connection comes back (R10).
 */
export function FoundGuidanceCard({ point, custody }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const online = useIsOnline();
  const query = useNearbyPlaces(point, online);

  return (
    <View
      testID="found-guidance"
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
        {t('places.guidance.title')}
      </Text>
      <Text style={[styles.body, { color: colors.text }]}>
        {t(
          custody === 'SEEN_ON_STREET' ? 'places.guidance.whySeenOnStreet' : 'places.guidance.why',
        )}
      </Text>
      <View accessibilityLiveRegion="polite" style={styles.state}>
        {!online && !query.data ? (
          <Text style={[styles.body, { color: colors.muted }]}>{t('places.guidance.offline')}</Text>
        ) : query.isPending ? (
          <ActivityIndicator
            color={colors.primary}
            accessibilityLabel={t('places.guidance.loading')}
          />
        ) : query.isError ? (
          <View style={styles.state} accessibilityRole="alert">
            <Text style={[styles.body, { color: colors.danger }]}>
              {t('places.guidance.error')}
            </Text>
            <Button
              label={t('places.guidance.retry')}
              variant="secondary"
              loading={query.isFetching}
              onPress={() => void query.refetch()}
            />
          </View>
        ) : query.data.items.length === 0 ? (
          <Text testID="found-guidance-empty" style={[styles.body, { color: colors.muted }]}>
            {t('places.guidance.empty', { km: PLACES_GUIDANCE_RADIUS_KM })}
          </Text>
        ) : (
          <PlaceList places={query.data.items} />
        )}
      </View>
    </View>
  );
}

function PlaceList({ places }: { places: NearbyPlace[] }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? places : places.slice(0, PLACES_SHOWN_FIRST);
  const hidden = places.length - shown.length;
  return (
    <View testID="found-guidance-list" style={styles.list}>
      <Text style={[styles.listTitle, { color: colors.text }]} accessibilityRole="header">
        {t('places.guidance.listTitle')}
      </Text>
      {/* OSM hours are often out of date, and not every place reads chips. */}
      <Text style={[styles.detail, { color: colors.muted }]}>{t('places.guidance.callFirst')}</Text>
      {shown.map((place) => (
        <PlaceRow key={`${place.source}:${place.id}`} place={place} />
      ))}
      {hidden > 0 ? (
        <Button
          testID="found-guidance-more"
          label={t('places.guidance.showMore', { count: hidden })}
          variant="secondary"
          onPress={() => setExpanded(true)}
        />
      ) : null}
      {hasOsmPlaces(places) ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={t('places.attribution')}
          onPress={() => void Linking.openURL(OSM_COPYRIGHT_URL)}
          style={styles.attribution}
          hitSlop={4}
        >
          <Text style={[styles.attributionText, { color: colors.primary }]}>
            {t('places.attribution')}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function PlaceRow({ place }: { place: NearbyPlace }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const kind = place.org ? t(`org.kind.${place.org.kind}`) : t(`places.kind.${place.kind}`);
  const distance = t('places.guidance.distance', { km: formatKm(place.distanceKm, i18n.language) });
  const meta = `${kind} · ${distance}`;
  const hours = placeHours(place, hoursLabels(t));
  const details = [meta, place.addressText, hours].filter(Boolean).join(', ');
  const org = place.org;

  const info = (
    <>
      <View style={styles.nameRow}>
        <Text style={[styles.name, { color: colors.text }]} numberOfLines={2}>
          {place.name}
        </Text>
        {org ? <VerifiedBadge variant="compact" /> : null}
        {org ? (
          <Ionicons
            name="chevron-forward"
            size={20}
            color={colors.muted}
            style={styles.chevron}
            accessibilityElementsHidden
            importantForAccessibility="no"
          />
        ) : null}
      </View>
      <Text style={[styles.meta, { color: colors.muted }]}>{meta}</Text>
      {place.addressText ? (
        <Text style={[styles.detail, { color: colors.text }]}>{place.addressText}</Text>
      ) : null}
      {hours ? (
        <Text style={[styles.detail, { color: colors.muted }]} numberOfLines={3}>
          {hours}
        </Text>
      ) : null}
    </>
  );

  return (
    <View style={[styles.row, { borderColor: colors.border }]}>
      {org ? (
        <Pressable
          accessibilityRole="link"
          // What the row is in the label (read even with hints off); what the tap does in the hint.
          accessibilityLabel={`${place.name}, ${t('org.badge.label')}, ${details}`}
          accessibilityHint={t('places.guidance.openOrgHint')}
          onPress={() =>
            router.push({ pathname: '/organizations/[slug]', params: { slug: org.publicSlug } })
          }
          style={({ pressed }) => [styles.info, { opacity: pressed ? 0.85 : 1 }]}
        >
          {info}
        </Pressable>
      ) : (
        <View accessible accessibilityLabel={`${place.name}, ${details}`} style={styles.info}>
          {info}
        </View>
      )}
      <ButtonRow>
        {place.phone ? (
          <Button
            label={t('places.guidance.call')}
            accessibilityLabel={t('places.guidance.callA11y', { name: place.name })}
            variant="secondary"
            onPress={() => void openPhoneCall(place.phone as string, t)}
          />
        ) : null}
        <Button
          label={t('places.guidance.directions')}
          accessibilityLabel={t('places.guidance.directionsA11y', { name: place.name })}
          variant="secondary"
          onPress={() => void openDirections(place.location, place.name, Platform.OS)}
        />
      </ButtonRow>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
  title: { fontSize: 18, fontWeight: '700' },
  body: { fontSize: 15, lineHeight: 21 },
  state: { gap: spacing.sm },
  list: { gap: spacing.sm },
  listTitle: { fontSize: 16, fontWeight: '700', marginTop: spacing.xs },
  row: { borderWidth: 1, borderRadius: radius.sm, padding: spacing.sm, gap: spacing.sm },
  info: { gap: 2, minHeight: MIN_TOUCH, justifyContent: 'center' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  name: { fontSize: 16, fontWeight: '700', flexShrink: 1 },
  chevron: { marginLeft: 'auto' },
  meta: { fontSize: 14 },
  detail: { fontSize: 14, lineHeight: 20 },
  attribution: { minHeight: MIN_TOUCH, justifyContent: 'center', alignSelf: 'flex-start' },
  attributionText: { fontSize: 13, textDecorationLine: 'underline' },
});
