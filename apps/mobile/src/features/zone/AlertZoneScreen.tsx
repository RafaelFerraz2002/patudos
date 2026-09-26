import { ALERT_ZONE_RADIUS_M, type LatLng } from '@patudos/shared';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSession } from '@/auth/session-store';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { Section } from '@/components/ui/Section';
import { StateView } from '@/components/ui/StateView';
import { FALLBACK_CENTER } from '@/features/alerts/LocationPicker';
import { usePinLocation } from '@/features/alerts/use-pin-location';
import { LocationCard } from '@/features/feed/LocationCard';
import { MIN_TOUCH, spacing, useTheme } from '@/theme';
import { PushSection } from './PushSection';
import { usePutZone, useZone, zoneSaveBody } from './queries';
import { RadiusChips } from './RadiusChips';
import { ZoneMap } from './ZoneMap';

/** "Zona de alertas": where and how far to be told about lost and found animals, plus push. */
export function AlertZoneScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const status = useSession((s) => s.status);
  const zone = useZone();

  if (status === 'signedOut') {
    return (
      <StateView
        kind="empty"
        icon="locate-outline"
        title={t('zone.title')}
        body={t('zone.signIn')}
        actionLabel={t('social.feed.signIn')}
        onAction={() => router.push('/(auth)/login')}
      />
    );
  }
  if (status === 'loading' || zone.isPending) {
    return <StateView kind="loading" title={t('common.loading')} />;
  }
  if (zone.isError) {
    return (
      <StateView
        kind="error"
        title={t('zone.loadError')}
        actionLabel={t('common.retry')}
        onAction={() => void zone.refetch()}
      />
    );
  }
  return <ZoneForm />;
}

function ZoneForm() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const saved = useZone().data?.zone ?? null;
  const putZone = usePutZone();
  const pin = usePinLocation();
  const { onChange: setPin } = pin;

  const [radiusM, setRadiusM] = useState<number>(saved?.radiusM ?? ALERT_ZONE_RADIUS_M.default);
  const [enabled, setEnabled] = useState(saved?.enabled ?? true);
  const [justSaved, setJustSaved] = useState(false);
  // The point to send: the one the user chose in this session (null = not moved, keep the
  // stored point). The marker shows the stored (shifted) point, and re-sending that would
  // shift it again. `located`: "use my location" was pressed; its point arrives in pin.pin.
  const chosen = useRef<LatLng | null>(null);
  const located = useRef(false);

  // The saved zone places the marker once; afterwards it follows the user and the saves.
  const initialised = useRef(false);
  useEffect(() => {
    if (initialised.current) return;
    initialised.current = true;
    if (saved) setPin(saved.location);
  }, [saved, setPin]);

  const centre = pin.pin ?? saved?.location ?? FALLBACK_CENTER;

  const edited = () => {
    setJustSaved(false);
    putZone.reset();
  };
  const move = (next: LatLng) => {
    chosen.current = next;
    located.current = false;
    setPin(next);
    edited();
  };
  const locateMe = () => {
    chosen.current = null;
    located.current = true;
    pin.locateMe();
    edited();
  };

  const save = () => {
    const body = zoneSaveBody({
      hasZone: saved !== null,
      moved: chosen.current ?? (located.current && pin.pin ? pin.pin : null),
      shown: centre,
      radiusM,
      enabled,
    });
    putZone.mutate(body, {
      onSuccess: (response) => {
        // Later saves in this session re-send the same chosen point (same stored result).
        if (body.location) {
          chosen.current = body.location;
          located.current = false;
        }
        if (response.zone) setPin(response.zone.location);
        setJustSaved(true);
      },
    });
  };

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={[styles.body, { color: colors.text }]}>{t('zone.body')}</Text>
      <Notice kind="info" text={t('zone.privacyNote')} />
      {!saved ? (
        <View style={styles.gapXs}>
          <Text style={[styles.strong, { color: colors.text }]}>{t('zone.notSet')}</Text>
          <Text style={[styles.body, { color: colors.muted }]}>{t('zone.setHint')}</Text>
        </View>
      ) : null}

      <View style={styles.gapSm}>
        <Button
          label={t('zone.locate')}
          variant="secondary"
          onPress={locateMe}
          loading={pin.locating}
        />
        {pin.showLocationCard ? (
          <LocationCard
            location={pin.location}
            title={t('zone.title')}
            idleBody={t('zone.locationBody')}
            onDismiss={pin.dismissAsk}
          />
        ) : null}
        <ZoneMap centre={centre} radiusM={radiusM} onChange={move} />
        <Text style={[styles.hint, { color: colors.muted }]}>{t('zone.pinHint')}</Text>
      </View>

      <Section title={t('zone.radius')}>
        <RadiusChips
          radiusM={radiusM}
          onChange={(value) => {
            setRadiusM(value);
            edited();
          }}
        />
      </Section>

      <View style={styles.switchRow}>
        <Text style={[styles.strong, styles.flex, { color: colors.text }]} nativeID="zone-enabled">
          {t('zone.enable')}
        </Text>
        <Switch
          value={enabled}
          onValueChange={(value) => {
            setEnabled(value);
            edited();
          }}
          accessibilityLabel={t('zone.enable')}
          accessibilityLabelledBy="zone-enabled"
          trackColor={{ true: colors.primary, false: colors.border }}
        />
      </View>

      {putZone.isError ? <Notice kind="error" text={t('zone.saveError')} /> : null}
      {justSaved ? (
        <>
          <Notice kind="success" text={t('zone.saved')} />
          <Notice kind="info" text={t('zone.savedNote')} />
        </>
      ) : null}
      <Button label={t('zone.save')} onPress={save} loading={putZone.isPending} />

      <PushSection />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.lg },
  body: { fontSize: 15, lineHeight: 22 },
  strong: { fontSize: 16, fontWeight: '600' },
  hint: { fontSize: 13, lineHeight: 18 },
  gapXs: { gap: spacing.xs },
  gapSm: { gap: spacing.sm },
  switchRow: { flexDirection: 'row', alignItems: 'center', minHeight: MIN_TOUCH, gap: spacing.md },
  flex: { flex: 1 },
});
