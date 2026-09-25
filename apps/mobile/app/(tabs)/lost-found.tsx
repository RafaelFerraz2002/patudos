import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { StateView } from '@/components/ui/StateView';
import { spacing } from '@/theme';

export default function LostFoundScreen() {
  const { t } = useTranslation();
  return (
    <Screen>
      {/* Emergency actions are always one tap away; wired up in Phase 3. */}
      <View style={styles.actions}>
        <Button label={t('lostFound.lostCta')} disabled />
        <Button label={t('lostFound.foundCta')} variant="secondary" disabled />
      </View>
      <StateView
        kind="empty"
        title={t('lostFound.emptyTitle')}
        body={t('lostFound.emptyBody')}
        icon="alert-circle-outline"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({ actions: { padding: spacing.md, gap: spacing.sm } });
