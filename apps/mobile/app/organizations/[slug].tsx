import { type PublicOrganization } from '@patudos/shared';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Linking, Platform, StyleSheet, Text, View } from 'react-native';
import { useSession } from '@/auth/session-store';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Notice } from '@/components/ui/Notice';
import { Screen } from '@/components/ui/Screen';
import { StateView } from '@/components/ui/StateView';
import { VerifiedBadge } from '@/components/ui/VerifiedBadge';
import { FoundCard } from '@/features/found/FoundCard';
import { StaticPointMap } from '@/features/found/StaticPointMap';
import {
  displayWebsite,
  mailtoUrl,
  openDirections,
  safeWebsite,
} from '@/features/organizations/links';
import {
  isOrgNotFound,
  useMyOrganization,
  useOrganization,
  useOrganizationFoundReports,
} from '@/features/organizations/queries';
import { ReportSheet } from '@/features/posts/ReportSheet';
import { Avatar } from '@/features/profile/Avatar';
import { openPhoneCall, formatPhone } from '@/lib/phone';
import { radius, spacing, useTheme } from '@/theme';

/** Public profile of a verified organization (`patudos://organizations/<slug>`). */
export default function OrganizationProfileScreen() {
  const { t } = useTranslation();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const org = useOrganization(slug);

  return (
    <>
      <Stack.Screen options={{ title: org.data?.name ?? t('org.profile.title') }} />
      <Screen>
        {org.isPending ? (
          <StateView kind="loading" title={t('common.loading')} />
        ) : org.isError ? (
          isOrgNotFound(org.error) ? (
            <StateView
              kind="empty"
              icon="business-outline"
              title={t('org.profile.notFound')}
              body={t('org.profile.notFoundBody')}
            />
          ) : (
            <StateView
              kind="error"
              title={t('org.profile.loadError')}
              actionLabel={t('common.retry')}
              onAction={() => void org.refetch()}
            />
          )
        ) : (
          <OrganizationProfile org={org.data} />
        )}
      </Screen>
    </>
  );
}

function OrganizationProfile({ org }: { org: PublicOrganization }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const signedIn = useSession((s) => s.status === 'signedIn');
  const sessionUser = useSession((s) => s.user);
  // My own profile has no "Denunciar" (the session copy of /me may predate the approval).
  const myOrg = useMyOrganization(sessionUser?.accountType === 'ORGANIZATION');
  const mine =
    sessionUser?.org?.publicSlug === org.publicSlug || myOrg.data?.publicSlug === org.publicSlug;
  const found = useOrganizationFoundReports(org.publicSlug);
  const [reporting, setReporting] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const reports = found.data?.pages.flatMap((p) => p.items) ?? [];
  const website = safeWebsite(org.website);

  const onReport = () => {
    if (!signedIn) router.push('/(auth)/login');
    else setReporting(true);
  };

  const header = (
    <View style={styles.header}>
      <View style={styles.identity}>
        <Avatar
          name={org.name}
          photo={org.logo}
          size={72}
          accessibilityLabel={t('org.profile.logoA11y', { name: org.name })}
        />
        <View style={styles.identityText}>
          <Text style={[styles.name, { color: colors.text }]} accessibilityRole="header">
            {org.name}
          </Text>
          <VerifiedBadge variant="full" />
          <Text style={[styles.muted, { color: colors.muted }]}>{t(`org.kind.${org.kind}`)}</Text>
        </View>
      </View>

      {notice ? <Notice kind={notice.kind} text={notice.text} /> : null}

      <View style={styles.actions}>
        <Button
          testID="org-call"
          label={`${t('org.profile.call')} · ${formatPhone(org.phone)}`}
          onPress={() => void openPhoneCall(org.phone, t)}
        />
        <Button
          testID="org-directions"
          label={t('org.profile.directions')}
          variant="secondary"
          onPress={() => void openDirections(org.location, org.name, Platform.OS)}
        />
        {website ? (
          <Button
            testID="org-website"
            label={`${t('org.profile.website')} · ${displayWebsite(website)}`}
            variant="secondary"
            onPress={() => void Linking.openURL(website)}
          />
        ) : null}
        {org.contactEmail ? (
          <Button
            testID="org-email"
            label={`${t('org.profile.email')} · ${org.contactEmail}`}
            variant="secondary"
            onPress={() => void Linking.openURL(mailtoUrl(org.contactEmail as string))}
          />
        ) : null}
      </View>

      {org.description ? (
        <InfoBlock label={t('org.profile.about')}>
          <Text style={[styles.body, { color: colors.text }]}>{org.description}</Text>
        </InfoBlock>
      ) : null}

      <InfoBlock label={t('org.profile.address')}>
        <Text style={[styles.body, { color: colors.text }]}>{org.addressText}</Text>
      </InfoBlock>
      <StaticPointMap
        point={org.location}
        mapLabel={t('org.profile.mapLabel', { name: org.name })}
        markerLabel={org.name}
      />

      {org.openingHours ? (
        <InfoBlock label={t('org.profile.openingHours')}>
          <Text style={[styles.body, { color: colors.text }]}>{org.openingHours}</Text>
        </InfoBlock>
      ) : null}

      <Text style={[styles.sectionTitle, { color: colors.text }]} accessibilityRole="header">
        {t('org.profile.foundReports')}
      </Text>
    </View>
  );

  return (
    <>
      {!mine ? (
        <Stack.Screen
          options={{
            headerRight: () => (
              <IconButton
                icon="flag-outline"
                accessibilityLabel={t('org.profile.report')}
                onPress={onReport}
              />
            ),
          }}
        />
      ) : null}
      <FlatList
        data={reports}
        keyExtractor={(r) => r.id}
        contentContainerStyle={styles.content}
        ListHeaderComponent={header}
        renderItem={({ item }) => (
          <FoundCard
            report={item}
            showHeldAt={false}
            onPress={() => router.push({ pathname: '/found/[id]', params: { id: item.id } })}
          />
        )}
        ListEmptyComponent={
          found.isPending ? (
            <StateView kind="loading" title={t('common.loading')} />
          ) : found.isError ? (
            <StateView
              kind="error"
              title={t('org.profile.foundReportsError')}
              actionLabel={t('common.retry')}
              onAction={() => void found.refetch()}
            />
          ) : (
            <Text style={[styles.muted, { color: colors.muted }]}>
              {t('org.profile.foundReportsEmpty')}
            </Text>
          )
        }
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (found.hasNextPage && !found.isFetchingNextPage) void found.fetchNextPage();
        }}
        ListFooterComponent={
          found.isFetchingNextPage ? <StateView kind="loading" title={t('common.loading')} /> : null
        }
      />
      <ReportSheet
        visible={reporting}
        onClose={() => setReporting(false)}
        // The profile never carries the account id: the API takes the organization id (USER).
        target={{ targetType: 'USER', targetId: org.id }}
        onResult={setNotice}
      />
    </>
  );
}

function InfoBlock({ label, children }: { label: string; children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <View
      accessible
      style={[styles.block, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <Text style={[styles.label, { color: colors.muted }]}>{label}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.sm },
  header: { gap: spacing.md, marginBottom: spacing.xs },
  identity: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  identityText: { flex: 1, gap: spacing.xs, alignItems: 'flex-start' },
  name: { fontSize: 22, fontWeight: '800' },
  muted: { fontSize: 15 },
  actions: { gap: spacing.sm },
  block: { gap: spacing.xs, padding: spacing.md, borderWidth: 1, borderRadius: radius.md },
  label: { fontSize: 13, fontWeight: '600' },
  body: { fontSize: 16, lineHeight: 23 },
  sectionTitle: { fontSize: 18, fontWeight: '800', marginTop: spacing.sm },
});
